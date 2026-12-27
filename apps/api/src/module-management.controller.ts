import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Req, UseGuards, ForbiddenException, Delete, ConflictException } from '@nestjs/common';
import { AuthGuard } from './auth.guard';
import { randomUUID } from 'crypto';
import { PrismaService } from './prisma.service';
import { ModulesCache } from './modules.cache';

const MODULES = [
  ['home','Home'],['my-profile','My Profile'],['streamers','Streamers'],['live-now','Live Now'],
  ['zom-short','Zom Short'],['games-library','Games Library'],['find-squad','Find Squad'],
  ['messages','Messages'],['tournaments','Tournaments'],['challenges','Challenges'],
  ['communities','Communities'],['watch-party','Watch Party'],['talent-arena','Talent Arena'],
  ['gaming-market','Gaming Market'],['game-radar','Game Radar'],['voice-rooms','Voice Rooms'],
  ['gamer-match','Gamer Match'],['clip-battle','Clip Battle'],['stream-schedule','Stream Schedule'],
  ['notifications','Notifications'],['creator-studio','Creator Studio'],['admin-dashboard','Admin Dashboard'],
  ['settings','Settings']
] as const;

const ADMIN_PERMISSIONS = [
  'users.view','users.suspend','creator_applications.review','tournaments.review',
  'clips.review','communities.moderate','audit.view','notifications.send','badges.manage'
] as const;

async function ensureModules(db: PrismaService, cache: ModulesCache) {
  const rows = await cache.all();
  if (MODULES.every(([key]) => rows.some(r => r.key === key))) return rows;
  await db.platformModule.createMany({
    data: MODULES.map(([key, name], sortOrder) => ({ key, name, sortOrder })), skipDuplicates: true
  });
  cache.clear();
  return cache.all();
}

@Controller('modules')
export class PublicModulesController {
  constructor(private db: PrismaService, private cache: ModulesCache) {}
  @Get()
  async list() {
    // Module metadata is not private content. ModuleAccessGuard enforces the same policy on API routes.
    const rows = await ensureModules(this.db, this.cache);
    return rows.map(({ key, name, description, externalUrl, icon, isCustom, enabled, visible, allowedRoles, sortOrder }) =>
      ({ key, name, description, externalUrl, icon, isCustom, enabled, visible, allowedRoles, sortOrder }));
  }
}

@UseGuards(AuthGuard)
@Controller('admin/modules')
export class ModuleManagementController {
  constructor(private db: PrismaService, private cache: ModulesCache) {}
  private owner(req: any) {
    if (req.user.role !== 'OWNER') throw new ForbiddenException('Owner access is required for module settings');
  }
  @Get()
  async list(@Req() req: any) {
    this.owner(req);
    this.cache.clear();
    return ensureModules(this.db, this.cache);
  }
  @Post()
  async createCustom(@Req() req: any, @Body() body: any) {
    this.owner(req);
    const name = String(body.name || '').trim();
    const description = String(body.description || '').trim();
    if (name.length < 2 || name.length > 60) throw new BadRequestException('Section name must be 2 to 60 characters');
    if (description.length > 1200) throw new BadRequestException('Description is too long');
    const derivedKey = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const key = String(body.key || (derivedKey || `section-${randomUUID().slice(0, 8)}`)).slice(0, 48);
    if (!/^[a-z0-9][a-z0-9-]{1,47}$/.test(key)) throw new BadRequestException('Use an English section key such as gaming-news');
    const roles = Array.isArray(body.allowedRoles) ? [...new Set(body.allowedRoles)] : ['GUEST','USER','CREATOR','ADMIN','OWNER'];
    const valid = ['GUEST','USER','CREATOR','ADMIN','OWNER'];
    if (!roles.every((r: string) => valid.includes(r))) throw new BadRequestException('Invalid role in allowedRoles');
    let externalUrl: string | null = null;
    if (body.externalUrl) {
      try {
        const url = new URL(String(body.externalUrl));
        if (url.protocol !== 'https:') throw new Error();
        externalUrl = url.toString();
      } catch { throw new BadRequestException('External link must be a valid HTTPS URL'); }
    }
    const existing = await this.db.platformModule.findUnique({ where: { key } });
    if (existing) throw new ConflictException('A section with this key already exists');
    const item = await this.db.platformModule.create({
      data: {
        key, name, description: description || null, externalUrl,
        icon: String(body.icon || '✧').slice(0, 6),
        isCustom: true, sortOrder: Number.isInteger(body.sortOrder) ? Math.max(0, Math.min(500, body.sortOrder)) : 500,
        allowedRoles: roles.join(',')
      }
    });
    this.cache.clear();
    await this.db.auditLog.create({
      data: { actorId: req.user.sub, action: 'CUSTOM_MODULE_CREATED', targetType: 'PlatformModule', targetId: key, details: JSON.stringify({ name }) }
    });
    return item;
  }

  @Patch(':key')
  async update(@Req() req: any, @Param('key') key: string, @Body() body: any) {
    this.owner(req);
        const data: any = {};
    if (typeof body.enabled === 'boolean') data.enabled = body.enabled;
    if (typeof body.visible === 'boolean') data.visible = body.visible;
    if (typeof body.name === 'string' && body.name.trim()) data.name = body.name.trim().slice(0, 60);
    if (Number.isInteger(body.sortOrder) && body.sortOrder >= 0 && body.sortOrder <= 500) data.sortOrder = body.sortOrder;
    if (Array.isArray(body.allowedRoles)) {
      const roles = [...new Set(body.allowedRoles)];
      const valid = ['GUEST','USER','CREATOR','ADMIN','OWNER'];
      if (!roles.every((r: string) => valid.includes(r))) throw new BadRequestException('Invalid role in allowedRoles');
      data.allowedRoles = roles.join(',');
    }
    if (typeof body.maintenanceMessage === 'string') data.maintenanceMessage = body.maintenanceMessage.slice(0, 250);
    if (typeof body.description === 'string') data.description = body.description.slice(0, 1200);
    if (typeof body.icon === 'string' && body.icon.trim()) data.icon = body.icon.trim().slice(0, 6);
    if (Object.prototype.hasOwnProperty.call(body, 'externalUrl')) {
      if (body.externalUrl === null || body.externalUrl === '') data.externalUrl = null;
      else {
        try {
          const url = new URL(String(body.externalUrl));
          if (url.protocol !== 'https:') throw new Error();
          data.externalUrl = url.toString();
        } catch { throw new BadRequestException('External link must be a valid HTTPS URL'); }
      }
    }
    if (!Object.keys(data).length) throw new BadRequestException('No valid module settings supplied');
    const current = await this.db.platformModule.findUnique({ where: { key } });
    if (!current) throw new BadRequestException('Unknown module key');
    if (!current.isCustom && ['description','externalUrl','icon'].some(k => Object.prototype.hasOwnProperty.call(data, k))) {
      throw new BadRequestException('Content fields can only be edited on custom sections');
    }
    const updated = await this.db.platformModule.update({ where: { key }, data });
    this.cache.clear();
    await this.db.auditLog.create({ data: {
      actorId: req.user.sub, action: 'MODULE_SETTINGS_UPDATED', targetType: 'PlatformModule',
      targetId: key, details: JSON.stringify(data)
    }});
    return updated;
  }

  @Delete(':key')
  async deleteCustom(@Req() req: any, @Param('key') key: string) {
    this.owner(req);
    const module = await this.db.platformModule.findUnique({ where: { key } });
    if (!module || !module.isCustom) throw new BadRequestException('Only custom sections can be deleted');
    await this.db.platformModule.delete({ where: { key } });
    this.cache.clear();
    await this.db.auditLog.create({
      data: { actorId: req.user.sub, action: 'CUSTOM_MODULE_DELETED', targetType: 'PlatformModule', targetId: key }
    });
    return { deleted: true };
  }
}

@UseGuards(AuthGuard)
@Controller('admin/staff')
export class AdminStaffController {
  constructor(private db: PrismaService) {}
  private owner(req: any) {
    if (req.user.role !== 'OWNER') throw new ForbiddenException('Owner access is required');
  }
  @Get()
  async list(@Req() req: any) {
    this.owner(req);
    return this.db.user.findMany({
      where: { role: 'ADMIN' },
      select: { id: true, username: true, email: true, isActive: true, adminPermissions: { where: { revokedAt: null } } },
      orderBy: { createdAt: 'desc' }
    });
  }
  @Post(':id/permissions')
  async grant(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    this.owner(req);
    if (!ADMIN_PERMISSIONS.includes(body.permission)) throw new BadRequestException('Unsupported admin permission');
    const admin = await this.db.user.findUnique({ where: { id } });
    if (!admin || admin.role !== 'ADMIN') throw new BadRequestException('Target user is not an Admin');
    const permission = await this.db.adminPermission.upsert({
      where: { userId_permission: { userId: id, permission: body.permission } },
      create: { userId: id, permission: body.permission, grantedBy: req.user.sub },
      update: { revokedAt: null, grantedBy: req.user.sub, grantedAt: new Date() }
    });
    await this.db.auditLog.create({ data: { actorId: req.user.sub, action: 'ADMIN_PERMISSION_GRANTED', targetType: 'User', targetId: id, details: body.permission }});
    return permission;
  }
  @Post(':id/permissions/:permission/revoke')
  async revoke(@Req() req: any, @Param('id') id: string, @Param('permission') permission: string) {
    this.owner(req);
    const result = await this.db.adminPermission.updateMany({
      where: { userId: id, permission, revokedAt: null }, data: { revokedAt: new Date() }
    });
    await this.db.auditLog.create({ data: { actorId: req.user.sub, action: 'ADMIN_PERMISSION_REVOKED', targetType: 'User', targetId: id, details: permission }});
    return { revoked: result.count };
  }
}
