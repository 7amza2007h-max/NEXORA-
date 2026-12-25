import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException,
  Param, Patch, Post, Req, UseGuards
} from '@nestjs/common';
import { randomInt } from 'crypto';
import { AuthGuard } from './auth.guard';
import { ModuleAccessGuard } from './module-access.guard';
import { PrismaService } from './prisma.service';
import { text } from './validate';

/** Standard seeding order, so byes are spread across the bracket and never meet each other. */
export function seedOrder(size: number): number[] {
  let order = [0];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap(s => [s, n - 1 - s]);
  }
  return order;
}

export function buildBracket(teams: string[]) {
  let size = 2;
  while (size < teams.length) size *= 2;
  const rounds = Math.log2(size);
  const matches: { round: number; position: number; label: string; teamA: string | null; teamB: string | null; status: string }[] = [];
  for (let round = 1; round <= rounds; round++) {
    const count = size / 2 ** round;
    const label = count === 1 ? 'Final' : count === 2 ? 'Semi-final' : `Round ${round}`;
    for (let position = 0; position < count; position++) {
      matches.push({ round, position, label, teamA: null, teamB: null, status: 'SCHEDULED' });
    }
  }
  const slots = seedOrder(size).map(seed => teams[seed] ?? null);
  for (let i = 0; i < size / 2; i++) {
    const m = matches[i];
    m.teamA = slots[2 * i];
    m.teamB = slots[2 * i + 1];
    if (!m.teamA || !m.teamB) {
      m.status = 'BYE';
      const next = matches.find(x => x.round === 2 && x.position === Math.floor(i / 2))!;
      next[i % 2 === 0 ? 'teamA' : 'teamB'] = m.teamA || m.teamB;
    }
  }
  return matches;
}

@UseGuards(ModuleAccessGuard)
@Controller('tournaments')
export class TournamentController {
  constructor(private db: PrismaService) {}

  private async manageable(req: any, id: string) {
    const t = await this.db.tournament.findUnique({ where: { id }, include: { teams: true, matches: true } });
    if (!t) throw new NotFoundException('Tournament not found');
    if (!['OWNER', 'ADMIN'].includes(req.user.role) && t.organizerId !== req.user.sub) throw new ForbiddenException();
    return t;
  }

  @Get(':id')
  async detail(@Param('id') id: string) {
    const t = await this.db.tournament.findFirst({
      where: { id, status: { in: ['APPROVED', 'LIVE', 'COMPLETED'] } },
      include: {
        game: true, organizer: { select: { username: true } },
        teams: { select: { id: true, name: true }, orderBy: { createdAt: 'asc' } },
        matches: { orderBy: [{ round: 'asc' }, { position: 'asc' }] }
      }
    });
    if (!t) throw new NotFoundException('Tournament not found');
    return t;
  }

  @UseGuards(AuthGuard) @Post(':id/teams')
  async join(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    const name = text(body?.name, 'Team name', 80, true)!;
    // Serializable: two simultaneous registrations cannot both take the last slot.
    return this.db.$transaction(async tx => {
      const t = await tx.tournament.findUnique({ where: { id }, include: { teams: true } });
      if (!t || t.status !== 'APPROVED') throw new NotFoundException('Tournament is not accepting registrations');
      if (t.teams.length >= t.maxTeams) throw new ConflictException('Tournament is full');
      if (t.teams.some(x => x.captain === req.user.sub)) throw new ConflictException('You already registered a team');
      if (t.teams.some(x => x.name.toLowerCase() === name.toLowerCase())) throw new ConflictException('Team name is taken');
      return tx.tournamentTeam.create({ data: { tournamentId: id, name, captain: req.user.sub } });
    }, { isolationLevel: 'Serializable' });
  }

  @UseGuards(AuthGuard) @Post(':id/bracket')
  async start(@Req() req: any, @Param('id') id: string) {
    const t = await this.manageable(req, id);
    if (t.status !== 'APPROVED') throw new BadRequestException('Only an approved tournament can be started');
    if (t.teams.length < 2) throw new BadRequestException('At least two teams are needed');
    const names = t.teams.map(x => x.name);
    for (let i = names.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [names[i], names[j]] = [names[j], names[i]];
    }
    await this.db.$transaction(async tx => {
      const claimed = await tx.tournament.updateMany({ where: { id, status: 'APPROVED' }, data: { status: 'LIVE' } });
      if (!claimed.count) throw new ConflictException('Tournament already started');
      await tx.tournamentMatch.deleteMany({ where: { tournamentId: id } });
      await tx.tournamentMatch.createMany({ data: buildBracket(names).map(m => ({ ...m, tournamentId: id })) });
      await tx.auditLog.create({ data: { actorId: req.user.sub, action: 'TOURNAMENT_BRACKET_CREATED', targetType: 'Tournament', targetId: id } });
    });
    return this.detail(id);
  }

  @UseGuards(AuthGuard) @Patch(':id/matches/:matchId')
  async result(@Req() req: any, @Param('id') id: string, @Param('matchId') matchId: string, @Body() body: any) {
    const t = await this.manageable(req, id);
    if (t.status !== 'LIVE') throw new BadRequestException('Tournament is not live');
    const match = t.matches.find(m => m.id === matchId);
    if (!match) throw new NotFoundException('Match not found');
    if (!match.teamA || !match.teamB || match.status === 'BYE') throw new BadRequestException('This match is not ready');
    const { scoreA, scoreB } = body || {};
    if (![scoreA, scoreB].every(n => Number.isInteger(n) && n >= 0 && n <= 9999) || scoreA === scoreB) {
      throw new BadRequestException('Enter two different whole-number scores');
    }
    const next = t.matches.find(m => m.round === match.round + 1 && m.position === Math.floor(match.position / 2));
    if (next?.status === 'COMPLETED') throw new ConflictException('The next match is already decided');
    const winner = scoreA > scoreB ? match.teamA : match.teamB;
    await this.db.$transaction(async tx => {
      await tx.tournamentMatch.update({ where: { id: matchId }, data: { scoreA, scoreB, status: 'COMPLETED' } });
      if (next) {
        await tx.tournamentMatch.update({
          where: { id: next.id }, data: match.position % 2 === 0 ? { teamA: winner } : { teamB: winner }
        });
      } else {
        await tx.tournament.update({ where: { id }, data: { status: 'COMPLETED' } });
      }
      await tx.auditLog.create({ data: { actorId: req.user.sub, action: 'TOURNAMENT_RESULT', targetType: 'TournamentMatch', targetId: matchId, details: `${scoreA}-${scoreB}` } });
    });
    return this.detail(id);
  }
}
