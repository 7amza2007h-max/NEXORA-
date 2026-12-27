import {
  BadRequestException, ConflictException, Controller, Delete, ForbiddenException,
  Get, NotFoundException, Param, Patch, Post, Body, Query, Req, UseGuards,
  UploadedFile, UseInterceptors, ServiceUnavailableException
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { join } from 'path';
import { ContentStatus, type Prisma } from '@prisma/client';
import { mkdirSync } from 'fs';
import { randomUUID } from 'crypto';
import { AuthGuard } from './auth.guard';
import { RateLimitGuard } from './rate-limit.guard';
import { photo } from './photo';
import { PrismaService } from './prisma.service';
import { NotifyService } from './notify.service';
import { date, text, webUrl } from './validate';
import { checkUpload, UPLOAD_TYPES } from './upload';
import { ModuleAccessGuard } from './module-access.guard';

const ADMIN_ROLES = ['OWNER', 'ADMIN'];
const OWNER_ROLE = 'OWNER';
const VALID_ROLES = ['USER', 'CREATOR', 'ADMIN'];

@UseGuards(ModuleAccessGuard)
@Controller()
export class PlatformController {
  constructor(private db: PrismaService, private notify: NotifyService) {}

  /** A newly published event goes to the organizer's followers and to devices that opted into tournament news. */
  private async announceTournament(t: { id: string; title: string; organizerId: string }) {
    const [followers, devices] = await Promise.all([
      this.notify.followerIds(t.organizerId, 'nTournaments'),
      this.db.pushSubscription.findMany({ where: { topicTournaments: true }, select: { userId: true }, distinct: ['userId'] })
    ]);
    await this.notify.send([...followers, ...devices.map(d => d.userId)].filter(id => id !== t.organizerId),
      { title: '🏆 بطولة جديدة', body: t.title, url: '/#Tournaments' });
  }

  private admin(user: any, ownerOnly = false, permission?: string) {
    if (ownerOnly ? user.role !== OWNER_ROLE : !ADMIN_ROLES.includes(user.role)) {
      throw new ForbiddenException('You do not have permission for this action');
    }
    if (permission && user.role !== OWNER_ROLE && !(user.adminPermissions || []).includes(permission)) {
      throw new ForbiddenException(`Missing admin permission: ${permission}`);
    }
  }

  private async creatorCan(user: any, permission: string) {
    if (ADMIN_ROLES.includes(user.role)) return true;
    if (user.role !== 'CREATOR') return false;
    const now = new Date();
    const grant = await this.db.creatorPermission.findFirst({
      where: { userId: user.sub, permission, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }
    });
    return !!grant;
  }

  /** At most one manual "live" alert per creator per 10 minutes, so toggling cannot spam followers. */
  private async announceLive(creatorId: string, username: string, title: string) {
    const recent = await this.db.auditLog.findFirst({ where: { actorId: creatorId, action: 'LIVE_ANNOUNCED', createdAt: { gt: new Date(Date.now() - 600_000) } } });
    if (recent) return;
    await this.audit(creatorId, 'LIVE_ANNOUNCED', 'User', creatorId);
    await this.notify.send(await this.notify.followerIds(creatorId, 'nLive'),
      { title: `🔴 ${username} فتح بث`, body: title, url: `/streamer?u=${encodeURIComponent(username)}` });
  }

  private async audit(actorId: string, action: string, targetType: string, targetId: string, details?: any) {
    await this.db.auditLog.create({
      data: { actorId, action, targetType, targetId, details: details ? JSON.stringify(details) : undefined }
    });
  }

  @UseGuards(AuthGuard)
  @Get('me')
  async me(@Req() req: any) {
    const user = await this.db.user.findUnique({
      where: { id: req.user.sub },
      select: {
        id: true, username: true, email: true, role: true, createdAt: true, emailVerifiedAt: true,
        profile: true, creatorProfile: true, levels: true, userGames: { include: { game: true } },
        badges: { include: { badge: true }, orderBy: { grantedAt: 'asc' } },
        permissions: { where: { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } },
        connectedAccounts: { select: { provider: true, externalId: true, displayName: true, createdAt: true } },
        adminPermissions: { where: { revokedAt: null } }
      }
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  /** Own display name (username) and picture. */
  @UseGuards(RateLimitGuard, AuthGuard)
  @Patch('me/account')
  async updateAccount(@Req() req: any, @Body() body: any) {
    const me = req.user.sub;
    if (body?.username !== undefined) {
      const username = String(body.username).trim();
      if (!/^[a-zA-Z0-9_]{3,24}$/.test(username) || /^removed_/i.test(username)) {
        throw new BadRequestException('Use 3 to 24 English letters, numbers or _');
      }
      const taken = await this.db.user.findFirst({ where: { id: { not: me }, username: { equals: username, mode: 'insensitive' } }, select: { id: true } });
      if (taken) throw new BadRequestException('That username is taken');
      try { await this.db.user.update({ where: { id: me }, data: { username } }); }
      catch (e: any) { if (e?.code === 'P2002') throw new BadRequestException('That username is taken'); throw e; }
    }
    if (body?.avatar !== undefined) {
      const avatarUrl = body.avatar === null ? null : photo(body.avatar);
      await this.db.profile.upsert({ where: { userId: me }, create: { userId: me, avatarUrl }, update: { avatarUrl } });
    }
    return { saved: true };
  }

  @UseGuards(AuthGuard)
  @Patch('me/profile')
  async updateProfile(@Req() req: any, @Body() body: any) {
    const data: any = {};
    if (typeof body.bio === 'string') data.bio = body.bio.slice(0, 500);
    if (typeof body.country === 'string') data.country = body.country.slice(0, 80);
    if (typeof body.language === 'string') data.language = body.language.slice(0, 12);
    if (typeof body.avatarUrl === 'string') data.avatarUrl = webUrl(body.avatarUrl, 'Avatar URL');
    if (typeof body.coverUrl === 'string') data.coverUrl = webUrl(body.coverUrl, 'Cover URL');
    return this.db.profile.upsert({
      where: { userId: req.user.sub },
      create: { userId: req.user.sub, ...data },
      update: data
    });
  }

  @Get('games')
  async games() {
    return this.db.game.findMany({ orderBy: { name: 'asc' } });
  }

  @UseGuards(AuthGuard)
  @Get('me/games')
  async myGames(@Req() req: any) {
    return this.db.userGame.findMany({ where: { userId: req.user.sub }, include: { game: true }, orderBy: { game: { name: 'asc' } } });
  }

  @UseGuards(AuthGuard)
  @Post('me/games')
  async addMyGame(@Req() req: any, @Body() body: any) {
    if (!body.gameId) throw new BadRequestException('Choose a game');
    return this.db.userGame.upsert({
      where: { userId_gameId: { userId: req.user.sub, gameId: body.gameId } },
      create: {
        userId: req.user.sub, gameId: body.gameId,
        playerId: body.playerId ? String(body.playerId).slice(0, 100) : null,
        platform: body.platform ? String(body.platform).slice(0, 60) : null,
        region: body.region ? String(body.region).slice(0, 60) : null,
        rank: body.rank ? String(body.rank).slice(0, 60) : null,
        role: body.role ? String(body.role).slice(0, 60) : null
      },
      update: {
        playerId: body.playerId ? String(body.playerId).slice(0, 100) : null,
        platform: body.platform ? String(body.platform).slice(0, 60) : null,
        region: body.region ? String(body.region).slice(0, 60) : null,
        rank: body.rank ? String(body.rank).slice(0, 60) : null,
        role: body.role ? String(body.role).slice(0, 60) : null
      },
      include: { game: true }
    });
  }

  @Get('live-now')
  async liveNow() {
    return this.db.user.findMany({
      where: {
        role: 'CREATOR', isActive: true,
        creatorProfile: { is: { status: 'ACTIVE' } },
        streams: { some: { isLive: true } }
      },
      select: {
        id: true, username: true, profile: true, creatorProfile: true,
        streams: { where: { isLive: true }, orderBy: { updatedAt: 'desc' } },
        _count: { select: { followers: true } }
      },
      orderBy: { createdAt: 'desc' }
    });
  }

  @Get('streamers')
  async streamers() {
    return this.db.user.findMany({
      where: { role: 'CREATOR', isActive: true, creatorProfile: { is: { status: 'ACTIVE' } } },
      select: { id: true, username: true, profile: true, creatorProfile: true, streams: true, _count: { select: { followers: true } } },
      orderBy: { createdAt: 'desc' }
    });
  }

  @UseGuards(AuthGuard)
  @Post('follows/:userId')
  async follow(@Req() req: any, @Param('userId') userId: string) {
    if (req.user.sub === userId) throw new BadRequestException('You cannot follow yourself');
    if (!(await this.db.user.findUnique({ where: { id: userId } }))) throw new NotFoundException('User not found');
    const existing = await this.db.follow.findUnique({ where: { followerId_followedId: { followerId: req.user.sub, followedId: userId } } });
    const follow = await this.db.follow.upsert({
      where: { followerId_followedId: { followerId: req.user.sub, followedId: userId } },
      create: { followerId: req.user.sub, followedId: userId },
      update: {}
    });
    if (!existing) {
      const follower = await this.db.user.findUnique({ where: { id: req.user.sub }, select: { username: true } });
      await this.notify.send([userId], { title: 'New follower', body: `@${follower?.username || 'A gamer'} started following you.` });
    }
    return follow;
  }

  @UseGuards(AuthGuard)
  @Delete('follows/:userId')
  async unfollow(@Req() req: any, @Param('userId') userId: string) {
    await this.db.follow.deleteMany({ where: { followerId: req.user.sub, followedId: userId } });
    return { success: true };
  }

  @UseGuards(AuthGuard)
  @Get('squad-posts')
  async squadPosts(@Query('gameId') gameId?: string) {
    return this.db.squadPost.findMany({
      where: { status: 'OPEN', ...(gameId ? { gameId } : {}) },
      include: { user: { select: { id: true, username: true, profile: true } }, game: true },
      orderBy: { createdAt: 'desc' }, take: 100
    });
  }

  @UseGuards(AuthGuard)
  @Post('squad-posts')
  async createSquadPost(@Req() req: any, @Body() body: any) {
    if (!body.gameId || !body.title?.trim()) throw new BadRequestException('Game and title are required');
    return this.db.squadPost.create({
      data: {
        userId: req.user.sub, gameId: body.gameId,
        title: String(body.title).slice(0, 140),
        description: body.description ? String(body.description).slice(0, 1000) : null,
        region: body.region ? String(body.region).slice(0, 80) : null,
        rank: body.rank ? String(body.rank).slice(0, 80) : null,
        micRequired: !!body.micRequired
      }, include: { game: true, user: { select: { username: true } } }
    });
  }

  @Get('tournaments')
  async tournaments() {
    return this.db.tournament.findMany({
      where: { status: { in: ['APPROVED', 'LIVE', 'COMPLETED'] } },
      include: { game: true, organizer: { select: { username: true } }, _count: { select: { teams: true } } },
      orderBy: { createdAt: 'desc' }, take: 100
    });
  }

  @UseGuards(AuthGuard)
  @Post('tournaments')
  async createTournament(@Req() req: any, @Body() body: any) {
    const title = text(body.title, 'Title', 160, true)!;
    if (!body.gameId) throw new BadRequestException('Game is required');
    const allowed = await this.creatorCan(req.user, 'create_tournament');
    if (!allowed) throw new ForbiddenException('Tournament creation is not enabled for your account');
    const admin = ADMIN_ROLES.includes(req.user.role);
    const maxTeams = Math.max(2, Math.min(256, Number(body.maxTeams) || 16));
    const row = await this.db.tournament.create({
      data: {
        title,
        description: text(body.description, 'Description', 2000),
        gameId: body.gameId, createdById: req.user.sub, organizerId: req.user.sub,
        maxTeams, startsAt: date(body.startsAt, 'start date'),
        status: admin ? 'APPROVED' : 'PENDING_REVIEW',
        approvalStatus: admin ? 'APPROVED' : 'PENDING_REVIEW'
      }, include: { game: true }
    });
    await this.audit(req.user.sub, 'TOURNAMENT_CREATED', 'Tournament', row.id, { status: row.status });
    if (row.status === 'APPROVED') await this.announceTournament(row);
    return row;
  }

  @UseGuards(AuthGuard)
  @Patch('tournaments/:id/review')
  async reviewTournament(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    this.admin(req.user, false, 'tournaments.review');
    const decision = body.decision === 'APPROVE' ? 'APPROVED' : body.decision === 'REJECT' ? 'CANCELLED' : null;
    if (!decision) throw new BadRequestException('Decision must be APPROVE or REJECT');
    const before = await this.db.tournament.findUnique({ where: { id }, select: { status: true } });
    const row = await this.db.tournament.update({
      where: { id },
      data: { status: decision, approvalStatus: decision },
      include: { game: true }
    });
    await this.audit(req.user.sub, 'TOURNAMENT_REVIEWED', 'Tournament', id, { decision });
    await this.notify.send([row.createdById], { title: 'Tournament review updated', body: `Your tournament "${row.title}" was ${decision.toLowerCase()}.` });
    if (decision === 'APPROVED' && before?.status !== 'APPROVED') await this.announceTournament(row);
    return row;
  }

  @UseGuards(AuthGuard)
  @Patch('tournaments/:id/status')
  async tournamentStatus(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    const tournament = await this.db.tournament.findUnique({ where: { id } });
    if (!tournament) throw new NotFoundException('Tournament not found');
    const admin = ADMIN_ROLES.includes(req.user.role);
    const organizer = tournament.organizerId === req.user.sub;
    if (!admin && !organizer) throw new ForbiddenException();
    const allowed = ['LIVE', 'COMPLETED', 'CANCELLED'];
    if (!allowed.includes(body.status)) throw new BadRequestException('Invalid tournament status');
    if (!admin && tournament.status !== 'APPROVED' && tournament.status !== 'LIVE') {
      throw new ForbiddenException('Tournament must be approved before managing it');
    }
    const result = await this.db.tournament.update({ where: { id }, data: { status: body.status } });
    await this.audit(req.user.sub, 'TOURNAMENT_STATUS_CHANGED', 'Tournament', id, { status: body.status });
    if (body.status === 'LIVE' && tournament.status !== 'LIVE') {
      const teams = await this.db.tournamentTeam.findMany({ where: { tournamentId: id }, select: { captain: true } });
      const followers = await this.notify.followerIds(tournament.organizerId, 'nTournaments');
      await this.notify.send([...teams.map(x => x.captain), ...followers], { title: '🏆 بدأت البطولة', body: tournament.title, url: '/#Tournaments' });
    }
    return result;
  }

  @UseGuards(AuthGuard)
  @Get('zom-shorts')
  async shorts(@Req() req: any, @Query('moderation') moderation?: string) {
    const canModerate = ADMIN_ROLES.includes(req.user.role);
    const where: Prisma.ZomShortWhereInput = {};

if (!(moderation === 'true' && canModerate)) {
  if (req.user.role === 'CREATOR') {
    where.OR = [
  { status: ContentStatus.PUBLISHED },
  { creatorId: req.user.sub }
];
  } else {
    where.status = ContentStatus.PUBLISHED;
  }
}
    return this.db.zomShort.findMany({
      where,
      include: { creator: { select: { id: true, username: true, profile: true } }, game: true, _count: { select: { likes: true } } },
      orderBy: { createdAt: 'desc' }, take: 100
    });
  }

  @UseGuards(AuthGuard)
  @Post('zom-shorts')
  async createShort(@Req() req: any, @Body() body: any) {
    if (!['CREATOR', 'ADMIN', 'OWNER'].includes(req.user.role)) throw new ForbiddenException('Creator account required');
    const title = text(body.title, 'Title', 140, true)!;
    const mediaUrl = webUrl(body.mediaUrl, 'Media URL', true)!;
    return this.db.zomShort.create({
      data: {
        creatorId: req.user.sub, title, mediaUrl,
        sourceUrl: webUrl(body.sourceUrl, 'Source URL'),
        sourcePlatform: body.sourcePlatform ? String(body.sourcePlatform).slice(0, 40) : 'NEXORA Upload',
        gameId: body.gameId || null,
        durationSeconds: body.durationSeconds ? Math.max(1, Math.min(900, Number(body.durationSeconds))) : null,
        status: 'PENDING_REVIEW'
      }, include: { creator: { select: { username: true } }, game: true }
    });
  }

  @UseGuards(AuthGuard)
  @Post('zom-shorts/:id/like')
  async likeShort(@Req() req: any, @Param('id') id: string) {
    const short = await this.db.zomShort.findUnique({ where: { id } });
    if (!short || short.status !== 'PUBLISHED') throw new NotFoundException('Clip not found');
    const existing = await this.db.zomShortLike.findUnique({ where: { shortId_userId: { shortId: id, userId: req.user.sub } } });
    if (existing) {
      await this.db.zomShortLike.delete({ where: { id: existing.id } });
      return { liked: false };
    }
    await this.db.zomShortLike.create({ data: { shortId: id, userId: req.user.sub } });
    return { liked: true };
  }

  @UseGuards(AuthGuard)
  @Patch('zom-shorts/:id/review')
  async reviewShort(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    this.admin(req.user, false, 'clips.review');
    const status = body.decision === 'APPROVE' ? 'PUBLISHED' : body.decision === 'REJECT' ? 'REJECTED' : null;
    if (!status) throw new BadRequestException('Decision must be APPROVE or REJECT');
    const row = await this.db.zomShort.update({ where: { id }, data: { status }, include: { creator: { select: { username: true } } } });
    if (status === 'PUBLISHED') {
      await this.notify.send(await this.notify.followerIds(row.creatorId, 'nShorts'),
        { title: `🎬 مقطع جديد من ${row.creator.username}`, body: row.title, url: `/streamer?u=${encodeURIComponent(row.creator.username)}` });
    }
    await this.audit(req.user.sub, 'ZOM_SHORT_REVIEWED', 'ZomShort', id, { status });
    await this.notify.send([row.creatorId], { title: 'Zom Short review updated', body: `Your clip "${row.title}" was ${status.toLowerCase()}.` });
    return row;
  }

  @UseGuards(AuthGuard)
  @Get('communities')
  async communities() {
    return this.db.community.findMany({
      include: { creator: { select: { username: true } }, _count: { select: { members: true, posts: true } } },
      orderBy: { createdAt: 'desc' }, take: 100
    });
  }

  @UseGuards(AuthGuard)
  @Post('communities')
  async createCommunity(@Req() req: any, @Body() body: any) {
    if (!body.name?.trim()) throw new BadRequestException('Community name is required');
    const name = String(body.name).trim().slice(0, 60);
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + randomUUID().slice(0, 5);
    return this.db.community.create({
      data: { name, slug, description: body.description ? String(body.description).slice(0, 1000) : null, createdById: req.user.sub,
        members: { create: { userId: req.user.sub } } },
      include: { _count: { select: { members: true } } }
    });
  }

  @UseGuards(AuthGuard)
  @Post('communities/:id/join')
  async joinCommunity(@Req() req: any, @Param('id') id: string) {
    return this.db.communityMember.upsert({
      where: { communityId_userId: { communityId: id, userId: req.user.sub } },
      create: { communityId: id, userId: req.user.sub }, update: {}
    });
  }

  @UseGuards(AuthGuard)
  @Get('communities/:id/posts')
  async communityPosts(@Param('id') id: string) {
    return this.db.communityPost.findMany({
      where: { communityId: id }, include: { author: { select: { username: true } } },
      orderBy: { createdAt: 'desc' }, take: 100
    });
  }

  @UseGuards(AuthGuard)
  @Post('communities/:id/posts')
  async createCommunityPost(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    const member = await this.db.communityMember.findUnique({ where: { communityId_userId: { communityId: id, userId: req.user.sub } } });
    if (!member) throw new ForbiddenException('Join this community before posting');
    if (!body.body?.trim()) throw new BadRequestException('Post cannot be empty');
    return this.db.communityPost.create({
      data: { communityId: id, authorId: req.user.sub, body: String(body.body).slice(0, 3000) },
      include: { author: { select: { username: true } } }
    });
  }

  @UseGuards(AuthGuard)
  @Get('users/search')
  async searchUsers(@Query('q') q?: string) {
    if (!q || q.trim().length < 2) return [];
    return this.db.user.findMany({
      where: { username: { contains: q.trim(), mode: 'insensitive' }, isActive: true },
      select: { id: true, username: true, role: true }, take: 15
    });
  }

  @UseGuards(AuthGuard)
  @Get('messages')
  async messages(@Req() req: any) {
    return this.db.message.findMany({
      where: { conversation: { is: { members: { some: { userId: req.user.sub } } } } },
      include: { sender: { select: { id: true, username: true } }, conversation: { include: { members: { include: { user: { select: { id: true, username: true } } } } } } },
      orderBy: { createdAt: 'desc' }, take: 100
    });
  }

  @UseGuards(AuthGuard)
  @Post('messages')
  async sendMessage(@Req() req: any, @Body() body: any) {
    if (!body.targetUserId || !body.body?.trim()) throw new BadRequestException('Recipient and message are required');
    if (body.targetUserId === req.user.sub) throw new BadRequestException('Cannot message yourself');
    const target = await this.db.user.findUnique({ where: { id: body.targetUserId } });
    if (!target) throw new NotFoundException('Recipient not found');
    let convo = await this.db.conversation.findFirst({
      where: { AND: [
        { members: { some: { userId: req.user.sub } } },
        { members: { some: { userId: body.targetUserId } } }
      ] }
    });
    if (!convo) {
      convo = await this.db.conversation.create({
        data: { members: { create: [{ userId: req.user.sub }, { userId: body.targetUserId }] } }
      });
    }
    const message = await this.db.message.create({
      data: { conversationId: convo.id, senderId: req.user.sub, body: String(body.body).slice(0, 2000) },
      include: { sender: { select: { username: true } } }
    });
    await this.notify.send([body.targetUserId], { title: 'New message', body: `New message from @${message.sender.username}.` });
    return message;
  }

  @UseGuards(AuthGuard)
  @Get('notifications')
  async notifications(@Req() req: any) {
    return this.db.notification.findMany({ where: { userId: req.user.sub }, orderBy: { createdAt: 'desc' }, take: 100 });
  }

  @UseGuards(AuthGuard)
  @Patch('notifications/:id/read')
  async readNotification(@Req() req: any, @Param('id') id: string) {
    await this.db.notification.updateMany({ where: { id, userId: req.user.sub }, data: { readAt: new Date() } });
    return { success: true };
  }

  @UseGuards(AuthGuard)
  @Get('levels')
  async levels(@Req() req: any) {
    return this.db.userLevel.upsert({ where: { userId: req.user.sub }, create: { userId: req.user.sub }, update: {} });
  }

  @UseGuards(AuthGuard)
  @Get('game-radar')
  async gameRadar() {
    return this.db.game.findMany({
      include: { _count: { select: { players: true, featureItems: true } } },
      orderBy: { name: 'asc' }
    });
  }

  @UseGuards(AuthGuard)
  @Get('gamer-match')
  async gamerMatch(@Req() req: any, @Query('gameId') gameId?: string, @Query('region') region?: string) {
    if (!gameId) throw new BadRequestException('Choose a game to find compatible players');
    return this.db.userGame.findMany({
      where: {
        gameId, userId: { not: req.user.sub },
        ...(region ? { region: { contains: region, mode: 'insensitive' } } : {})
      },
      include: { game: true, user: { select: { id: true, username: true, profile: true } } },
      orderBy: [{ rank: 'asc' }, { region: 'asc' }], take: 50
    });
  }

  @UseGuards(AuthGuard)
  @Get('feature-items/:kind')
  async featureItems(@Param('kind') kind: string) {
    const kinds = ['CHALLENGE','WATCH_PARTY','VOICE_ROOM','TALENT_APPLICATION','MARKET_LISTING','CLIP_BATTLE','STREAM_SCHEDULE'];
    if (!kinds.includes(kind)) throw new NotFoundException('Feature type not found');
    return this.db.featureItem.findMany({
      where: { kind, status: 'OPEN' },
      include: { creator: { select: { id: true, username: true } }, game: true, _count: { select: { members: true } } },
      orderBy: [{ startsAt: 'asc' }, { createdAt: 'desc' }], take: 100
    });
  }

  @UseGuards(AuthGuard)
  @Post('feature-items/:kind')
  async createFeatureItem(@Req() req: any, @Param('kind') kind: string, @Body() body: any) {
    const kinds = ['CHALLENGE','WATCH_PARTY','VOICE_ROOM','TALENT_APPLICATION','MARKET_LISTING','CLIP_BATTLE','STREAM_SCHEDULE'];
    if (!kinds.includes(kind)) throw new NotFoundException('Feature type not found');
    if (!body.title?.trim()) throw new BadRequestException('A title is required');
    if (kind === 'CHALLENGE' && !(await this.creatorCan(req.user, 'create_challenges'))) {
      throw new ForbiddenException('Challenge creation is not enabled for your account');
    }
    if (['STREAM_SCHEDULE','CLIP_BATTLE'].includes(kind) && !['CREATOR','ADMIN','OWNER'].includes(req.user.role)) {
      throw new ForbiddenException('Creator account required');
    }
    const startsAt = body.startsAt ? new Date(body.startsAt) : null;
    if (startsAt && Number.isNaN(startsAt.getTime())) throw new BadRequestException('Invalid start date');
    const item = await this.db.featureItem.create({
      data: {
        kind, title: String(body.title).slice(0, 160),
        description: body.description ? String(body.description).slice(0, 2000) : null,
        url: webUrl(body.url, 'Link'),
        startsAt, gameId: body.gameId || null, creatorId: req.user.sub
      },
      include: { creator: { select: { username: true } }, game: true }
    });
    if (kind === 'STREAM_SCHEDULE' && req.user.role === 'CREATOR') {
      await this.notify.send(await this.notify.followerIds(req.user.sub, 'nSchedule'),
        { title: `🗓️ ${req.user.username} حدّد موعد بث`, body: item.title, url: `/streamer?u=${encodeURIComponent(req.user.username)}` });
    }
    if (kind === 'CHALLENGE') await this.audit(req.user.sub, 'CHALLENGE_CREATED', 'FeatureItem', item.id);
    return item;
  }

  @UseGuards(AuthGuard)
  @Post('feature-items/:id/join')
  async joinFeatureItem(@Req() req: any, @Param('id') id: string) {
    const item = await this.db.featureItem.findUnique({ where: { id } });
    if (!item || item.status !== 'OPEN') throw new NotFoundException('This activity is no longer open');
    return this.db.featureItemMember.upsert({
      where: { itemId_userId: { itemId: id, userId: req.user.sub } },
      create: { itemId: id, userId: req.user.sub }, update: {}
    });
  }

  @UseGuards(AuthGuard)
  @Patch('feature-items/:id/status')
  async updateFeatureStatus(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    const item = await this.db.featureItem.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Activity not found');
    if (item.creatorId !== req.user.sub && !ADMIN_ROLES.includes(req.user.role)) throw new ForbiddenException();
    if (!['OPEN','CLOSED','COMPLETED','CANCELLED'].includes(body.status)) throw new BadRequestException('Invalid status');
    return this.db.featureItem.update({ where: { id }, data: { status: body.status } });
  }

  @UseGuards(AuthGuard)
  @Get('creator/overview')
  async creatorOverview(@Req() req: any) {
    if (!['CREATOR', 'ADMIN', 'OWNER'].includes(req.user.role)) throw new ForbiddenException('Creator dashboard is not enabled');
    const [profile, shortCount, tournamentCount, permissions, followerCount] = await Promise.all([
      this.db.creatorProfile.findUnique({ where: { userId: req.user.sub } }),
      this.db.zomShort.count({ where: { creatorId: req.user.sub } }),
      this.db.tournament.count({ where: { organizerId: req.user.sub } }),
      this.db.creatorPermission.findMany({ where: { userId: req.user.sub, revokedAt: null } }),
      this.db.follow.count({ where: { followedId: req.user.sub } })
    ]);
    const [streams, ownShorts, ownTournaments] = await Promise.all([
      this.db.stream.findMany({ where: { creatorId: req.user.sub }, orderBy: { updatedAt: 'desc' } }),
      this.db.zomShort.findMany({ where: { creatorId: req.user.sub }, orderBy: { createdAt: 'desc' }, take: 10 }),
      this.db.tournament.findMany({ where: { organizerId: req.user.sub }, include: { game: true }, orderBy: { createdAt: 'desc' }, take: 10 })
    ]);
    return { profile, shortCount, tournamentCount, permissions, followerCount, streams, ownShorts, ownTournaments };
  }

  @UseGuards(AuthGuard)
  @Get('creator/streams')
  async creatorStreams(@Req() req: any) {
    if (req.user.role !== 'CREATOR') throw new ForbiddenException('Creator account required');
    return this.db.stream.findMany({ where: { creatorId: req.user.sub }, orderBy: { updatedAt: 'desc' } });
  }

  @UseGuards(AuthGuard)
  @Post('creator/streams')
  async saveCreatorStream(@Req() req: any, @Body() body: any) {
    if (req.user.role !== 'CREATOR') throw new ForbiddenException('Creator account required');
    const platforms = ['Twitch', 'Kick', 'YouTube'];
    if (!platforms.includes(body.platform)) throw new BadRequestException('Choose Twitch, Kick or YouTube');
    const streamUrl = webUrl(body.streamUrl, 'Stream URL', true)!;
    if (!body.title?.trim()) throw new BadRequestException('Stream title is required');
    const row = await this.db.stream.create({
      data: {
        creatorId: req.user.sub,
        title: String(body.title).slice(0, 160),
        gameName: body.gameName ? String(body.gameName).slice(0, 80) : null,
        platform: body.platform,
        streamUrl,
        isLive: !!body.isLive
      }
    });
    if (row.isLive) await this.announceLive(req.user.sub, req.user.username, row.title);
    return row;
  }

  @UseGuards(AuthGuard)
  @Patch('creator/streams/:id')
  async updateCreatorStream(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    if (!['CREATOR', 'ADMIN', 'OWNER'].includes(req.user.role)) throw new ForbiddenException();
    const stream = await this.db.stream.findUnique({ where: { id } });
    if (!stream || (stream.creatorId !== req.user.sub && !ADMIN_ROLES.includes(req.user.role))) throw new ForbiddenException();
    if (stream.source === 'KICK' && typeof body.isLive === 'boolean' && !ADMIN_ROLES.includes(req.user.role)) {
      throw new BadRequestException('Kick updates this live status automatically');
    }
    const updated = await this.db.stream.update({
      where: { id },
      data: {
        ...(typeof body.isLive === 'boolean' ? { isLive: body.isLive } : {}),
        ...(typeof body.title === 'string' ? { title: body.title.slice(0, 160) } : {}),
        ...(typeof body.gameName === 'string' ? { gameName: body.gameName.slice(0, 80) } : {})
      }
    });
    if (updated.isLive && !stream.isLive && stream.creatorId === req.user.sub) await this.announceLive(req.user.sub, req.user.username, updated.title);
    return updated;
  }

  @UseGuards(AuthGuard)
  @Get('admin/overview')
  async adminOverview(@Req() req: any) {
    this.admin(req.user);
    const [users, creators, tournamentsPending, shortsPending, communities, openSquads] = await Promise.all([
      this.db.user.count(), this.db.user.count({ where: { role: 'CREATOR' } }),
      this.db.tournament.count({ where: { status: 'PENDING_REVIEW' } }),
      this.db.zomShort.count({ where: { status: 'PENDING_REVIEW' } }),
      this.db.community.count(), this.db.squadPost.count({ where: { status: 'OPEN' } })
    ]);
    return { users, creators, tournamentsPending, shortsPending, communities, openSquads };
  }

  @UseGuards(AuthGuard)
  @Get('admin/users')
  async adminUsers(@Req() req: any) {
    this.admin(req.user, false, 'users.view');
    return this.db.user.findMany({
      select: { id: true, username: true, email: true, role: true, isActive: true, createdAt: true, creatorProfile: true, permissions: { where: { revokedAt: null } }, adminPermissions: { where: { revokedAt: null } } },
      orderBy: { createdAt: 'desc' }, take: 200
    });
  }

  @UseGuards(AuthGuard)
  @Patch('admin/users/:id/role')
  async updateRole(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    this.admin(req.user, true);
    if (!VALID_ROLES.includes(body.role)) throw new BadRequestException('Unsupported role');
    const existing = await this.db.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('User not found');
    if (existing.role === 'OWNER') throw new BadRequestException('Owner role is protected');
    if (body.role === 'CREATOR') {
      const kick = await this.db.connectedAccount.findUnique({ where: { userId_provider: { userId: id, provider: 'KICK' } } });
      if (!kick) throw new BadRequestException('A verified Kick account is required before Creator approval.');
    }
    const user = await this.db.user.update({ where: { id }, data: { role: body.role } });
    if (existing.role === 'ADMIN' && body.role !== 'ADMIN') {
      await this.db.adminPermission.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    if (body.role === 'CREATOR') {
      await this.db.creatorProfile.upsert({
        where: { userId: id },
        create: { userId: id, displayName: user.username, status: 'ACTIVE' },
        update: { status: 'ACTIVE' }
      });
    } else {
      await this.db.creatorProfile.updateMany({ where: { userId: id }, data: { status: 'SUSPENDED' } });
      if (existing.role === 'CREATOR') {
        await this.db.creatorPermission.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      }
    }
    await this.audit(req.user.sub, 'USER_ROLE_CHANGED', 'User', id, { role: body.role });
    return { id: user.id, username: user.username, role: user.role };
  }

  @UseGuards(AuthGuard)
  @Post('admin/creators/:id/activate')
  async activateCreator(@Req() req: any, @Param('id') id: string) {
    this.admin(req.user, true);
    const user = await this.db.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    if (['OWNER','ADMIN'].includes(user.role)) throw new BadRequestException('Privileged staff accounts cannot be converted to creators');
    const kick = await this.db.connectedAccount.findUnique({ where: { userId_provider: { userId: id, provider: 'KICK' } } });
    if (!kick) throw new BadRequestException('A verified Kick account is required before Creator approval.');
    await this.db.user.update({ where: { id }, data: { role: 'CREATOR' } });
    const profile = await this.db.creatorProfile.upsert({
      where: { userId: id }, create: { userId: id, displayName: user.username, status: 'ACTIVE' },
      update: { status: 'ACTIVE' }
    });
    await this.audit(req.user.sub, 'CREATOR_ACTIVATED', 'User', id);
    return profile;
  }

  @UseGuards(AuthGuard)
  @Patch('admin/creators/:id/status')
  async updateCreatorStatus(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    this.admin(req.user, true);
    if (!['ACTIVE','SUSPENDED','REVOKED'].includes(body.status)) {
      throw new BadRequestException('Status must be ACTIVE, SUSPENDED or REVOKED');
    }
    const user = await this.db.user.findUnique({ where: { id } });
    if (!user || ['OWNER','ADMIN'].includes(user.role)) throw new NotFoundException('Creator not found');
    if (body.status === 'ACTIVE') {
      const kick = await this.db.connectedAccount.findUnique({ where: { userId_provider: { userId: id, provider: 'KICK' } } });
      if (!kick) throw new BadRequestException('A verified Kick account is required to reactivate a Streamer.');
    }
    const status = body.status === 'ACTIVE' ? 'ACTIVE' : 'SUSPENDED';
    const result = await this.db.$transaction(async tx => {
      const profile = await tx.creatorProfile.upsert({
        where: { userId: id },
        create: { userId: id, displayName: user.username, status },
        update: { status }
      });
      const role = body.status === 'REVOKED' ? 'USER' : 'CREATOR';
      await tx.user.update({ where: { id }, data: { role } });
      if (body.status === 'REVOKED') {
        await tx.creatorPermission.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      }
      await tx.notification.create({ data: {
        userId: id,
        title: 'Streamer account status changed',
        body: body.status === 'ACTIVE' ? 'Your Creator access has been restored.' :
          body.status === 'REVOKED' ? 'Your Streamer approval has been revoked.' :
          'Your Creator access has been suspended by the platform.'
      }});
      await tx.auditLog.create({ data: {
        actorId: req.user.sub, action: `CREATOR_${body.status}`, targetType: 'User', targetId: id
      }});
      return profile;
    });
    await this.notify.push([id], { title: 'Streamer account status changed', body: 'Open NEXORA to see the update.' });
    return result;
  }

  @UseGuards(AuthGuard)
  @Post('admin/creators/:id/permissions')
  async grantCreatorPermission(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    this.admin(req.user, true);
    const supported = ['creator_dashboard', 'create_tournament', 'manage_clips', 'manage_community', 'create_challenges', 'feature_clips'];
    if (!supported.includes(body.permission)) throw new BadRequestException('Unsupported creator permission');
    const creator = await this.db.user.findUnique({ where: { id }, include: { creatorProfile: true } });
    if (!creator || creator.role !== 'CREATOR' || creator.creatorProfile?.status !== 'ACTIVE') {
      throw new BadRequestException('An active, approved Creator account is required before granting Creator permissions');
    }
    const grant = await this.db.creatorPermission.create({
      data: { userId: id, permission: body.permission, grantedBy: req.user.sub, expiresAt: body.expiresAt ? new Date(body.expiresAt) : null }
    });
    await this.audit(req.user.sub, 'CREATOR_PERMISSION_GRANTED', 'User', id, { permission: body.permission });
    return grant;
  }

  @UseGuards(AuthGuard)
  @Delete('admin/creators/:id/permissions/:permission')
  async revokeCreatorPermission(@Req() req: any, @Param('id') id: string, @Param('permission') permission: string) {
    this.admin(req.user, true);
    const result = await this.db.creatorPermission.updateMany({
      where: { userId: id, permission, revokedAt: null }, data: { revokedAt: new Date() }
    });
    await this.audit(req.user.sub, 'CREATOR_PERMISSION_REVOKED', 'User', id, { permission });
    return { revoked: result.count };
  }

  @UseGuards(AuthGuard)
  @Get('admin/zom-shorts/pending')
  async pendingShorts(@Req() req: any) {
    this.admin(req.user, false, 'clips.review');
    return this.db.zomShort.findMany({
      where: { status: 'PENDING_REVIEW' },
      include: { creator: { select: { id: true, username: true } }, game: true },
      orderBy: { createdAt: 'asc' }
    });
  }

  @UseGuards(AuthGuard)
  @Get('admin/tournaments/pending')
  async pendingTournaments(@Req() req: any) {
    this.admin(req.user, false, 'tournaments.review');
    return this.db.tournament.findMany({
      where: { status: 'PENDING_REVIEW' }, include: { game: true, organizer: { select: { username: true } } },
      orderBy: { createdAt: 'asc' }
    });
  }


  @UseGuards(AuthGuard)
  @Patch('admin/users/:id/status')
  async setUserStatus(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    this.admin(req.user, false, 'users.suspend');
    if (typeof body.isActive !== 'boolean') throw new BadRequestException('isActive must be true or false');
    const target = await this.db.user.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('User not found');
    if (target.role === 'OWNER') throw new BadRequestException('Owner account is protected');
    if (target.role === 'ADMIN' && req.user.role !== OWNER_ROLE) throw new ForbiddenException('Only the Owner can suspend or restore Admins');
    const updated = await this.db.user.update({ where: { id }, data: { isActive: body.isActive } });
    await this.audit(req.user.sub, body.isActive ? 'USER_REACTIVATED' : 'USER_SUSPENDED', 'User', id);
    return { id: updated.id, isActive: updated.isActive };
  }

  @UseGuards(AuthGuard)
  @Get('admin/communities/recent')
  async recentCommunityPosts(@Req() req: any) {
    this.admin(req.user, false, 'communities.moderate');
    return this.db.communityPost.findMany({
      include: { community: { select: { id: true, name: true } }, author: { select: { id: true, username: true } } },
      orderBy: { createdAt: 'desc' }, take: 100
    });
  }

  @UseGuards(AuthGuard)
  @Delete('admin/communities/posts/:id')
  async removeCommunityPost(@Req() req: any, @Param('id') id: string) {
    this.admin(req.user, false, 'communities.moderate');
    const post = await this.db.communityPost.findUnique({ where: { id } });
    if (!post) throw new NotFoundException('Community post not found');
    await this.db.communityPost.delete({ where: { id } });
    await this.audit(req.user.sub, 'COMMUNITY_POST_REMOVED', 'CommunityPost', id);
    await this.notify.send([post.authorId], { title: 'Community content moderated', body: 'One of your community posts was removed by the moderation team.' });
    return { removed: true };
  }

  @UseGuards(AuthGuard)
  @Post('admin/notifications/broadcast')
  async broadcastNotification(@Req() req: any, @Body() body: any) {
    this.admin(req.user, false, 'notifications.send');
    const title = String(body.title || '').trim().slice(0, 120);
    const message = String(body.body || '').trim().slice(0, 1000);
    const target = body.target === 'CREATORS' ? 'CREATORS' : body.target === 'USERS' ? 'USERS' : 'ALL';
    if (!title || !message) throw new BadRequestException('Title and message are required');
    const where: any = { isActive: true };
    if (target === 'CREATORS') where.role = 'CREATOR';
    if (target === 'USERS') where.role = 'USER';
    const recipients = await this.db.user.findMany({ where, select: { id: true } });
    if (!recipients.length) return { sent: 0 };
    const result = { count: await this.notify.send(recipients.map((u: {id:string}) => u.id), { title, body: message }) };
    await this.audit(req.user.sub, 'NOTIFICATION_BROADCAST', 'Notification', target, { sent: result.count, title });
    return { sent: result.count, target };
  }

  @UseGuards(AuthGuard)
  @Get('admin/audit-logs')
  async auditLogs(@Req() req: any) {
    this.admin(req.user, false, 'audit.view');
    return this.db.auditLog.findMany({
      include: { actor: { select: { username: true } } }, orderBy: { createdAt: 'desc' }, take: 100
    });
  }

  @UseGuards(AuthGuard)
  @Post('uploads')
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({
      destination: (_req, _file, cb) => {
        const dir = join(process.cwd(), 'uploads');
        mkdirSync(dir, { recursive: true });
        cb(null, dir);
      },
      filename: (_req, file, cb) => cb(null, `${Date.now()}-${randomUUID()}${UPLOAD_TYPES[file.mimetype] || '.bin'}`)
    }),
    limits: { fileSize: 150 * 1024 * 1024 },
    fileFilter: (req: any, file, cb) => {
      if (!['CREATOR', 'ADMIN', 'OWNER'].includes(req.user?.role)) {
        return cb(new BadRequestException('Creator account required for uploads'), false);
      }
      // Serverless disks are temporary, so accepting a file there would silently lose it.
      if (process.env.VERCEL) return cb(new ServiceUnavailableException('File uploads need persistent object storage, which is not configured yet.'), false);
      const ok = file.mimetype in UPLOAD_TYPES;
      cb(ok ? null : new BadRequestException('Only MP4, WebM, JPG, PNG and WebP files are supported'), ok);
    }
  }))
  upload(@Req() req: any, @UploadedFile() file: Express.Multer.File) {
    if (!['CREATOR', 'ADMIN', 'OWNER'].includes(req.user.role)) throw new ForbiddenException('Creator account required for uploads');
    if (!file) throw new BadRequestException('No file uploaded');
    checkUpload(file);
    return { mediaUrl: `${process.env.API_PUBLIC_URL || 'http://localhost:4000'}/uploads/${file.filename}`, filename: file.filename, size: file.size, mimeType: file.mimetype };
  }
}
