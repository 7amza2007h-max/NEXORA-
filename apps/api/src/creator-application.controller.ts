import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { IsIn, IsOptional, IsString, IsUrl, MaxLength, MinLength } from 'class-validator';
import { AuthGuard } from './auth.guard';
import { ModuleAccessGuard } from './module-access.guard';
import { PrismaService } from './prisma.service';
import { NotifyService } from './notify.service';

class ApplyDto {
  @IsString() @MinLength(3) @MaxLength(40) channelName!: string;
  @IsUrl({ protocols: ['https'], require_protocol: true }) channelUrl!: string;
  @IsIn(['KICK', 'TWITCH', 'YOUTUBE']) platform!: string;
  @IsString() @MinLength(20) @MaxLength(1000) description!: string;
}
class DecisionDto {
  @IsIn(['APPROVED', 'REJECTED']) status!: 'APPROVED' | 'REJECTED';
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

@UseGuards(AuthGuard, ModuleAccessGuard)
@Controller('creator-applications')
export class CreatorApplicationController {
  constructor(private db: PrismaService, private notify: NotifyService) {}

  private staff(req: any) {
    if (!['OWNER', 'ADMIN'].includes(req.user.role)) throw new ForbiddenException();
    if (req.user.role !== 'OWNER' && !(req.user.adminPermissions || []).includes('creator_applications.review')) throw new ForbiddenException('Missing admin permission: creator_applications.review');
  }

  @Get('me') mine(@Req() req: any) {
    return this.db.creatorApplication.findUnique({ where: { userId: req.user.sub } });
  }

  @Post() async apply(@Req() req: any, @Body() dto: ApplyDto) {
    if (req.user.role !== 'USER') throw new ForbiddenException('Only gamer accounts can apply');
    const userId = req.user.sub;
    const kick = await this.db.connectedAccount.findUnique({
      where: { userId_provider: { userId, provider: 'KICK' } }
    });
    if (!kick) throw new BadRequestException('Connect and verify your Kick account before applying to become a Streamer.');
    if (dto.platform !== 'KICK') throw new BadRequestException('A verified Kick account is required for Streamer applications.');
    let channelHost = '';
    try { channelHost = new URL(dto.channelUrl).hostname.toLowerCase(); } catch {}
    if (!['kick.com','www.kick.com'].includes(channelHost)) throw new BadRequestException('Streamer channel URL must be a Kick channel URL.');
    const old = await this.db.creatorApplication.findUnique({ where: { userId } });
    if (old?.status === 'PENDING_REVIEW') throw new ConflictException('Application already submitted');
    const data = { ...dto, status: 'PENDING_REVIEW', reason: null, reviewedBy: null, reviewedAt: null };
    return this.db.creatorApplication.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  }

  @Get() list(@Req() req: any) {
    this.staff(req);
    return this.db.creatorApplication.findMany({
      where: { status: 'PENDING_REVIEW' }, take: 50, orderBy: { updatedAt: 'asc' },
      include: { user: { select: { username: true } } }
    });
  }

  @Patch(':id') async decide(@Req() req: any, @Param('id') id: string, @Body() dto: DecisionDto) {
    this.staff(req);
    const reason = dto.reason?.trim() || null;
    if (dto.status === 'REJECTED' && !reason) throw new BadRequestException('A rejection reason is required');
    let applicant = '';
    const done = await this.db.$transaction(async tx => {
      const app = await tx.creatorApplication.findUnique({ where: { id } });
      if (!app || app.userId === req.user.sub) throw new ForbiddenException();
      const claimed = await tx.creatorApplication.updateMany({
        where: { id, status: 'PENDING_REVIEW' },
        data: { status: dto.status, reason, reviewedBy: req.user.sub, reviewedAt: new Date() }
      });
      if (!claimed.count) throw new ConflictException('Already reviewed');
      if (dto.status === 'APPROVED') {
        await tx.user.updateMany({ where: { id: app.userId, role: 'USER' }, data: { role: 'CREATOR' } });
        const profile = { displayName: app.channelName, bio: app.description.slice(0, 500), status: 'ACTIVE' as const };
        await tx.creatorProfile.upsert({ where: { userId: app.userId }, create: { userId: app.userId, ...profile }, update: profile });
      }
      applicant = app.userId;
      await tx.notification.create({ data: { userId: app.userId, title: 'Streamer application',
        body: dto.status === 'APPROVED' ? 'Your application was approved' : `Rejected: ${reason}` } });
      await tx.auditLog.create({ data: { actorId: req.user.sub, action: `CREATOR_${dto.status}`,
        targetType: 'CreatorApplication', targetId: id, details: reason } });
      return { ok: true };
    });
    await this.notify.push([applicant], { title: 'Streamer application', body: dto.status === 'APPROVED' ? 'Your application was approved' : 'Your application was reviewed' });
    return done;
  }
}
