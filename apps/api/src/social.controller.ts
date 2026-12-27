import {
  BadRequestException, Body, Controller, Delete, ForbiddenException, Get, NotFoundException,
  Param, Patch, Post, Req, UseGuards
} from '@nestjs/common';
import { AuthGuard } from './auth.guard';
import { ModuleAccessGuard } from './module-access.guard';
import { PrismaService } from './prisma.service';
import { NotifyService } from './notify.service';
import { text } from './validate';

const PREFS = ['nLive', 'nCategory', 'nTitle', 'nShorts', 'nTournaments', 'nAnnouncements', 'nSchedule'] as const;
const badgeSelect = { grantedAt: true, badge: { select: { id: true, name: true, description: true, icon: true, color: true } } };
// Only real push services, so the server can never be made to call an arbitrary address.
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

/** Public profile fields only: never email, session or connected-account data. */
const publicProfile = { select: { avatarUrl: true, coverUrl: true, bio: true, country: true } };

export function kickSlug(streamUrl?: string | null, displayName?: string | null) {
  const fromUrl = /kick\.com\/([A-Za-z0-9_-]+)/.exec(streamUrl || '')?.[1];
  return fromUrl || (displayName ? displayName.toLowerCase().replace(/_/g, '-').replace(/[^a-z0-9-]/g, '') : null);
}

@UseGuards(ModuleAccessGuard)
@Controller()
export class SocialController {
  constructor(private db: PrismaService, private notify: NotifyService) {}

  private staff(user: any) {
    if (user.role === 'OWNER') return;
    if (user.role === 'ADMIN' && (user.adminPermissions || []).includes('badges.manage')) return;
    throw new ForbiddenException('Missing admin permission: badges.manage');
  }

  @Get('streamers/:username')
  async streamer(@Param('username') username: string) {
    const u = await this.db.user.findFirst({
      where: { username, role: 'CREATOR', isActive: true, creatorProfile: { is: { status: 'ACTIVE' } } },
      select: {
        id: true, username: true, profile: publicProfile, creatorProfile: { select: { displayName: true, bio: true } },
        connectedAccounts: { where: { provider: 'KICK' }, select: { displayName: true } },
        streams: { orderBy: [{ isLive: 'desc' }, { updatedAt: 'desc' }], take: 5 },
        badges: { select: badgeSelect, orderBy: { grantedAt: 'asc' } },
        announcements: { orderBy: { createdAt: 'desc' }, take: 10, select: { id: true, body: true, createdAt: true } },
        shorts: { where: { status: 'PUBLISHED' }, orderBy: { createdAt: 'desc' }, take: 12, select: { id: true, title: true, mediaUrl: true } },
        tournamentsOrganized: {
          where: { status: { in: ['APPROVED', 'LIVE', 'COMPLETED'] } }, orderBy: { createdAt: 'desc' }, take: 8,
          select: { id: true, title: true, status: true, startsAt: true, game: { select: { name: true } } }
        },
        featureItems: {
          where: { kind: 'STREAM_SCHEDULE', status: 'OPEN', startsAt: { gte: new Date(Date.now() - 3_600_000) } },
          orderBy: { startsAt: 'asc' }, take: 6, select: { id: true, title: true, startsAt: true }
        },
        streamSessions: { where: { startedAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, orderBy: { startedAt: 'desc' }, take: 100 },
        _count: { select: { followers: true } }
      }
    });
    if (!u) throw new NotFoundException('Streamer not found');
    const { connectedAccounts, streams, streamSessions, featureItems, tournamentsOrganized, _count, ...rest } = u;
    const kick = streams.find(s => s.source === 'KICK');
    const games: Record<string, number> = {};
    let ms = 0;
    for (const s of streamSessions) {
      const length = (s.endedAt?.getTime() ?? Date.now()) - s.startedAt.getTime();
      ms += Math.min(length, 48 * 3_600_000);
      if (s.gameName) games[s.gameName] = (games[s.gameName] || 0) + 1;
    }
    return {
      ...rest,
      kickSlug: connectedAccounts.length ? kickSlug(kick?.streamUrl, connectedAccounts[0].displayName) : null,
      stream: streams.find(s => s.isLive) || null,
      followers: _count.followers,
      schedule: featureItems,
      tournaments: tournamentsOrganized,
      sessions: streamSessions.slice(0, 6),
      stats: { streams: streamSessions.length, hours: Math.round(ms / 3_600_000), games: Object.entries(games).sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => x[0]) }
    };
  }

  @Get('players/:username')
  async player(@Param('username') username: string) {
    const u = await this.db.user.findFirst({
      where: { username, isActive: true },
      select: {
        id: true, username: true, role: true, createdAt: true, profile: publicProfile,
        creatorProfile: { select: { status: true } },
        levels: { select: { gamingXp: true, watchingXp: true, communityXp: true } },
        userGames: { select: { id: true, rank: true, platform: true, role: true, game: { select: { name: true } } }, take: 12 },
        badges: { select: badgeSelect, orderBy: { grantedAt: 'asc' } },
        _count: { select: { followers: true, following: true } }
      }
    });
    if (!u) throw new NotFoundException('Player not found');
    return u;
  }

  @UseGuards(AuthGuard) @Get('follows/:userId')
  async followState(@Req() req: any, @Param('userId') userId: string) {
    const f = await this.db.follow.findUnique({ where: { followerId_followedId: { followerId: req.user.sub, followedId: userId } } });
    if (!f) return { following: false };
    return { following: true, games: f.games, ...Object.fromEntries(PREFS.map(k => [k, f[k]])) };
  }

  @UseGuards(AuthGuard) @Patch('follows/:userId')
  async followPrefs(@Req() req: any, @Param('userId') userId: string, @Body() body: any) {
    const data: any = {};
    for (const k of PREFS) if (typeof body?.[k] === 'boolean') data[k] = body[k];
    if (Array.isArray(body?.games)) data.games = body.games.filter((g: any) => typeof g === 'string').slice(0, 20).map((g: string) => g.slice(0, 80));
    const r = await this.db.follow.updateMany({ where: { followerId: req.user.sub, followedId: userId }, data });
    if (!r.count) throw new NotFoundException('Follow this account first');
    return { saved: true };
  }

  @UseGuards(AuthGuard) @Post('announcements')
  async announce(@Req() req: any, @Body() body: any) {
    if (req.user.role !== 'CREATOR') throw new ForbiddenException('Creator account required');
    const message = text(body?.body, 'Announcement', 500, true)!;
    const recent = await this.db.announcement.count({ where: { creatorId: req.user.sub, createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
    if (recent >= 5) throw new BadRequestException('You can post up to 5 announcements per hour');
    const row = await this.db.announcement.create({ data: { creatorId: req.user.sub, body: message } });
    await this.notify.send(await this.notify.followerIds(req.user.sub, 'nAnnouncements'), {
      title: `📣 ${req.user.username}`, body: message, url: `/streamer?u=${encodeURIComponent(req.user.username)}`
    });
    return row;
  }

  @UseGuards(AuthGuard) @Delete('announcements/:id')
  async removeAnnouncement(@Req() req: any, @Param('id') id: string) {
    const staff = ['OWNER', 'ADMIN'].includes(req.user.role);
    await this.db.announcement.deleteMany({ where: { id, ...(staff ? {} : { creatorId: req.user.sub }) } });
    return { removed: true };
  }

  @Get('push/key')
  pushKey() { return { key: this.notify.publicKey() }; }

  @UseGuards(AuthGuard) @Post('push/subscribe')
  async subscribe(@Req() req: any, @Body() body: any) {
    const endpoint = String(body?.endpoint || ''), p256dh = String(body?.keys?.p256dh || ''), auth = String(body?.keys?.auth || '');
    let url: URL;
    try { url = new URL(endpoint); } catch { throw new BadRequestException('Invalid subscription'); }
    if (url.protocol !== 'https:' || !PUSH_HOSTS.some(h => h.test(url.hostname)) || endpoint.length > 1000 || !p256dh || !auth || p256dh.length > 200 || auth.length > 100) {
      throw new BadRequestException('Invalid subscription');
    }
    const topic = typeof body.topicTournaments === 'boolean' ? { topicTournaments: body.topicTournaments } : {};
    const row = await this.db.pushSubscription.upsert({
      where: { endpoint },
      create: { endpoint, p256dh, auth, userId: req.user.sub, ...topic },
      update: { p256dh, auth, userId: req.user.sub, ...topic } // a shared device follows whoever signed in last
    });
    return { subscribed: true, topicTournaments: row.topicTournaments };
  }

  @UseGuards(AuthGuard) @Post('push/unsubscribe')
  async unsubscribe(@Req() req: any, @Body() body: any) {
    await this.db.pushSubscription.deleteMany({ where: { endpoint: String(body?.endpoint || ''), userId: req.user.sub } });
    return { subscribed: false };
  }

  @UseGuards(AuthGuard) @Post('push/test')
  async testPush(@Req() req: any) {
    await this.notify.push([req.user.sub], { title: 'NEXORA', body: 'Notifications are working / الإشعارات شغالة' });
    return { sent: true };
  }

  @UseGuards(AuthGuard) @Get('admin/badges')
  async badges(@Req() req: any) {
    this.staff(req.user);
    return this.db.badge.findMany({
      orderBy: { createdAt: 'asc' },
      include: { holders: { select: { user: { select: { id: true, username: true } } }, orderBy: { grantedAt: 'desc' }, take: 100 } }
    });
  }

  @UseGuards(AuthGuard) @Post('admin/badges')
  async createBadge(@Req() req: any, @Body() body: any) {
    this.staff(req.user);
    const name = text(body?.name, 'Badge name', 40, true)!;
    const color = /^#[0-9a-fA-F]{6}$/.test(body.color) ? body.color : '#8b5cff';
    if (await this.db.badge.findUnique({ where: { name } })) throw new BadRequestException('A badge with this name already exists');
    const badge = await this.db.badge.create({
      data: { name, color, icon: String(body.icon || '★').trim().slice(0, 8) || '★', description: text(body.description, 'Description', 300), createdById: req.user.sub }
    });
    await this.audit(req.user.sub, 'BADGE_CREATED', 'Badge', badge.id, name);
    return badge;
  }

  @UseGuards(AuthGuard) @Delete('admin/badges/:id')
  async deleteBadge(@Req() req: any, @Param('id') id: string) {
    this.staff(req.user);
    await this.db.badge.deleteMany({ where: { id } });
    await this.audit(req.user.sub, 'BADGE_DELETED', 'Badge', id);
    return { removed: true };
  }

  @UseGuards(AuthGuard) @Post('admin/badges/:id/grant')
  async grant(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    this.staff(req.user);
    const badge = await this.db.badge.findUnique({ where: { id } });
    if (!badge) throw new NotFoundException('Badge not found');
    const user = await this.db.user.findFirst({ where: { username: { equals: String(body?.username || '').trim(), mode: 'insensitive' } } });
    if (!user) throw new NotFoundException('User not found');
    if (await this.db.userBadge.findUnique({ where: { userId_badgeId: { userId: user.id, badgeId: id } } })) {
      throw new BadRequestException('This player already has the badge');
    }
    await this.db.userBadge.create({ data: { userId: user.id, badgeId: id, grantedById: req.user.sub } });
    await this.audit(req.user.sub, 'BADGE_GRANTED', 'User', user.id, badge.name);
    await this.notify.send([user.id], { title: `${badge.icon} شارة جديدة`, body: `انمنحتلك شارة «${badge.name}»`, url: `/player?u=${encodeURIComponent(user.username)}` });
    return { granted: true };
  }

  @UseGuards(AuthGuard) @Delete('admin/badges/:id/holders/:userId')
  async revoke(@Req() req: any, @Param('id') id: string, @Param('userId') userId: string) {
    this.staff(req.user);
    await this.db.userBadge.deleteMany({ where: { badgeId: id, userId } });
    await this.audit(req.user.sub, 'BADGE_REVOKED', 'User', userId, id);
    return { removed: true };
  }

  private audit(actorId: string, action: string, targetType: string, targetId: string, details?: string) {
    return this.db.auditLog.create({ data: { actorId, action, targetType, targetId, details } });
  }
}
