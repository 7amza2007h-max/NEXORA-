import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, Patch, Query, Req, UseGuards } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { AuthGuard } from './auth.guard';
import { ModuleAccessGuard } from './module-access.guard';
import { PrismaService } from './prisma.service';

type Row = { id: string; title: string; sub?: string; createdAt?: Date };
const cut = (s: string) => (s.length > 90 ? `${s.slice(0, 90)}…` : s);
const owner = (req: any) => { if (req.user.role !== 'OWNER') throw new ForbiddenException('Owner only'); };
// A broadcast is many identical notification rows; they are listed and removed as one.
const groupId = (title: string, body: string) => Buffer.from(JSON.stringify([title, body])).toString('base64url');

/** The Owner's content control. Private messages are deliberately not listed, and the audit log cannot be erased. */
@UseGuards(ModuleAccessGuard)
@Controller()
export class OwnerController {
  constructor(private db: PrismaService) {}

  private async list(type: string, q: string): Promise<Row[]> {
    const db = this.db, has = q ? { contains: q, mode: 'insensitive' as const } : undefined;
    const page = { take: 60, orderBy: { createdAt: 'desc' as const } };
    switch (type) {
      case 'tournaments': return (await db.tournament.findMany({ ...page, where: { title: has }, include: { game: true } })).map(x => ({ id: x.id, title: x.title, sub: `${x.game.name} · ${x.status}`, createdAt: x.createdAt }));
      case 'shorts': return (await db.zomShort.findMany({ ...page, where: { title: has }, include: { creator: true } })).map(x => ({ id: x.id, title: x.title, sub: `@${x.creator.username} · ${x.status}`, createdAt: x.createdAt }));
      case 'squad': return (await db.squadPost.findMany({ ...page, where: { title: has }, include: { user: true, game: true } })).map(x => ({ id: x.id, title: x.title, sub: `@${x.user.username} · ${x.game.name}`, createdAt: x.createdAt }));
      case 'communities': return (await db.community.findMany({ ...page, where: { name: has } })).map(x => ({ id: x.id, title: x.name, sub: cut(x.description || ''), createdAt: x.createdAt }));
      case 'posts': return (await db.communityPost.findMany({ ...page, where: { body: has }, include: { author: true, community: true } })).map(x => ({ id: x.id, title: cut(x.body), sub: `@${x.author.username} · ${x.community.name}`, createdAt: x.createdAt }));
      case 'items': return (await db.featureItem.findMany({ ...page, where: { title: has } })).map(x => ({ id: x.id, title: x.title, sub: `${x.kind} · ${x.status}`, createdAt: x.createdAt }));
      case 'announcements': return (await db.announcement.findMany({ ...page, where: { body: has } })).map(x => ({ id: x.id, title: cut(x.body), createdAt: x.createdAt }));
      case 'notifications': {
        const rows = await db.notification.groupBy({ by: ['title', 'body'], where: q ? { OR: [{ title: has }, { body: has }] } : {}, _count: { _all: true }, _max: { createdAt: true }, orderBy: { _max: { createdAt: 'desc' } }, take: 60 });
        return rows.map(x => ({ id: groupId(x.title, x.body), title: x.title, sub: `${cut(x.body)} (${x._count._all})`, createdAt: x._max.createdAt || undefined }));
      }
      case 'games': return (await db.game.findMany({ where: { name: has }, orderBy: { name: 'asc' }, take: 200 })).map(x => ({ id: x.id, title: x.name }));
      case 'streams': return (await db.stream.findMany({ where: { title: has }, orderBy: { updatedAt: 'desc' }, take: 60, include: { creator: true } })).map(x => ({ id: x.id, title: x.title, sub: `@${x.creator.username} · ${x.platform}`, createdAt: x.updatedAt }));
      case 'users': return (await db.user.findMany({ ...page, where: { username: has, role: { not: 'OWNER' }, NOT: { email: { endsWith: '@removed.invalid' } } } })).map(x => ({ id: x.id, title: x.username, sub: `${x.role}${x.isActive ? '' : ' · suspended'}`, createdAt: x.createdAt }));
      default: throw new BadRequestException('Unknown content type');
    }
  }

  private async remove(type: string, id: string): Promise<string> {
    const db = this.db, where = { id };
    switch (type) {
      case 'tournaments': return (await db.tournament.delete({ where })).title;
      case 'shorts': return (await db.zomShort.delete({ where })).title;
      case 'squad': return (await db.squadPost.delete({ where })).title;
      case 'communities': return (await db.community.delete({ where })).name;
      case 'posts': return cut((await db.communityPost.delete({ where })).body);
      case 'items': return (await db.featureItem.delete({ where })).title;
      case 'announcements': return cut((await db.announcement.delete({ where })).body);
      case 'streams': return (await db.stream.delete({ where })).title;
      case 'notifications': {
        let pair: unknown;
        try { pair = JSON.parse(Buffer.from(id, 'base64url').toString()); } catch { pair = null; }
        if (!Array.isArray(pair) || typeof pair[0] !== 'string' || typeof pair[1] !== 'string') throw new BadRequestException('Unknown notification');
        const r = await db.notification.deleteMany({ where: { title: pair[0], body: pair[1] } });
        if (!r.count) throw new NotFoundException('Already removed');
        return pair[0];
      }
      case 'games': {
        const used = await db.game.findUnique({ where, include: { _count: { select: { tournaments: true, squadPosts: true, shorts: true, featureItems: true } } } });
        if (!used) throw new NotFoundException('Already removed');
        if (Object.values(used._count).some(n => n > 0)) throw new BadRequestException('This game has tournaments, posts or clips. Delete those first.');
        return (await db.game.delete({ where })).name;
      }
      case 'users': {
        const user = await db.user.findUnique({ where });
        if (!user || user.role === 'OWNER') throw new ForbiddenException('This account cannot be removed');
        // The account is emptied and locked rather than deleted: tournaments and the audit log still refer to it.
        const gone = `removed_${randomBytes(6).toString('hex')}`;
        await db.$transaction([
          db.user.update({ where, data: { username: gone, email: `${gone}@removed.invalid`, passwordHash: randomBytes(32).toString('hex'), isActive: false, role: 'USER', sessionVersion: { increment: 1 } } }),
          db.profile.updateMany({ where: { userId: id }, data: { avatarUrl: null, coverUrl: null, bio: null, country: null } }),
          db.creatorProfile.deleteMany({ where: { userId: id } }),
          db.connectedAccount.deleteMany({ where: { userId: id } }),
          db.pushSubscription.deleteMany({ where: { userId: id } }),
          db.follow.deleteMany({ where: { OR: [{ followerId: id }, { followedId: id }] } }),
          db.announcement.deleteMany({ where: { creatorId: id } }),
          db.stream.deleteMany({ where: { creatorId: id } })
        ]);
        return user.username;
      }
      default: throw new BadRequestException('Unknown content type');
    }
  }

  @UseGuards(AuthGuard) @Get('owner/content/:type')
  content(@Req() req: any, @Param('type') type: string, @Query('q') q?: string) {
    owner(req);
    return this.list(type, typeof q === 'string' ? q.trim().slice(0, 60) : '');
  }

  @UseGuards(AuthGuard) @Delete('owner/content/:type/:id')
  async destroy(@Req() req: any, @Param('type') type: string, @Param('id') id: string) {
    owner(req);
    let name: string;
    try { name = await this.remove(type, id); }
    catch (e: any) { if (e?.code === 'P2025') throw new NotFoundException('Already removed'); throw e; }
    await this.db.auditLog.create({ data: { actorId: req.user.sub, action: type === 'games' ? 'GAME_DELETED' : 'OWNER_DELETE', targetType: type, targetId: type === 'games' ? name : id.slice(0, 190), details: name } });
    return { deleted: true };
  }

  @UseGuards(AuthGuard) @Patch('owner/content/:type/:id')
  async rename(@Req() req: any, @Param('type') type: string, @Param('id') id: string, @Body() body: any) {
    owner(req);
    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 120) : '';
    if (!title) throw new BadRequestException('A name is required');
    const db = this.db, where = { id };
    const actions: Record<string, () => Promise<unknown>> = {
      tournaments: () => db.tournament.update({ where, data: { title } }),
      shorts: () => db.zomShort.update({ where, data: { title } }),
      squad: () => db.squadPost.update({ where, data: { title } }),
      communities: () => db.community.update({ where, data: { name: title } }),
      items: () => db.featureItem.update({ where, data: { title } }),
      streams: () => db.stream.update({ where, data: { title } })
    };
    if (!actions[type]) throw new BadRequestException('This content cannot be renamed');
    try { await actions[type](); }
    catch (e: any) { if (e?.code === 'P2025') throw new NotFoundException('Already removed'); if (e?.code === 'P2002') throw new BadRequestException('That name is taken'); throw e; }
    await db.auditLog.create({ data: { actorId: req.user.sub, action: 'OWNER_RENAME', targetType: type, targetId: id, details: title } });
    return { saved: true };
  }

  // ---------- streamer studio: a creator's own things only ----------

  private creator(req: any) { if (req.user.role !== 'CREATOR') throw new ForbiddenException('Creator account required'); return req.user.sub as string; }

  @UseGuards(AuthGuard) @Get('creator/studio')
  async studio(@Req() req: any) {
    const me = this.creator(req), db = this.db;
    const [profile, followers, total, alerts, shorts, schedule, announcements] = await Promise.all([
      db.creatorProfile.findUnique({ where: { userId: me }, select: { displayName: true, bio: true } }),
      db.follow.findMany({ where: { followedId: me }, orderBy: { createdAt: 'desc' }, take: 50, select: { createdAt: true, follower: { select: { username: true } } } }),
      db.follow.count({ where: { followedId: me } }),
      db.follow.count({ where: { followedId: me, nLive: true } }),
      db.zomShort.findMany({ where: { creatorId: me }, orderBy: { createdAt: 'desc' }, take: 30, select: { id: true, title: true, status: true, _count: { select: { likes: true } } } }),
      db.featureItem.findMany({ where: { creatorId: me, kind: 'STREAM_SCHEDULE' }, orderBy: { startsAt: 'desc' }, take: 20, select: { id: true, title: true, startsAt: true } }),
      db.announcement.findMany({ where: { creatorId: me }, orderBy: { createdAt: 'desc' }, take: 10, select: { id: true, body: true, createdAt: true } })
    ]);
    return { username: req.user.username, profile, total, alerts, followers: followers.map(f => ({ username: f.follower.username, since: f.createdAt })), shorts, schedule, announcements };
  }

  @UseGuards(AuthGuard) @Patch('creator/studio')
  async saveStudio(@Req() req: any, @Body() body: any) {
    const me = this.creator(req);
    const displayName = typeof body?.displayName === 'string' ? body.displayName.trim().slice(0, 60) : '';
    if (!displayName) throw new BadRequestException('Channel name is required');
    await this.db.creatorProfile.update({ where: { userId: me }, data: { displayName, bio: typeof body.bio === 'string' ? body.bio.trim().slice(0, 500) : null } });
    return { saved: true };
  }

  @UseGuards(AuthGuard) @Delete('creator/studio/:type/:id')
  async removeOwn(@Req() req: any, @Param('type') type: string, @Param('id') id: string) {
    const me = this.creator(req);
    const r = type === 'shorts' ? await this.db.zomShort.deleteMany({ where: { id, creatorId: me } })
      : type === 'schedule' ? await this.db.featureItem.deleteMany({ where: { id, creatorId: me, kind: 'STREAM_SCHEDULE' } }) : { count: 0 };
    if (!r.count) throw new NotFoundException('Not found');
    return { deleted: true };
  }
}
