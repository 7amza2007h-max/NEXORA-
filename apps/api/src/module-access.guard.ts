import { CanActivate, ExecutionContext, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from './prisma.service';
import { ModulesCache } from './modules.cache';

/**
 * Enforces module availability server-side. The matching API family is tied to
 * the same stable key used by the Owner's Section Manager.
 */
@Injectable()
export class ModuleAccessGuard implements CanActivate {
  constructor(private db: PrismaService, private jwt: JwtService, private modules: ModulesCache) {}

  private moduleKey(path: string): string | null {
    const p = path.replace(/^\/api(?=\/)/, '');
    if (/^\/admin(\/|$)/.test(p)) return 'admin-dashboard';
    if (/^\/creator-applications(\/|$)/.test(p)) return 'creator-studio';
    if (/^\/(auth|health|modules)(\/|$)/.test(p)) return null;
    if (p === '/me') return null; // authentication bootstrap must remain available
    if (/^\/(me\/profile|me\/games)(\/|$)/.test(p) || /^\/levels(\/|$)/.test(p)) return 'my-profile';
    if (/^\/games(\/|$)/.test(p)) return 'games-library';
    if (/^\/live-now(\/|$)/.test(p)) return 'live-now';
    if (/^\/(streamers|follows)(\/|$)/.test(p)) return 'streamers';
    if (/^\/squad-posts(\/|$)/.test(p)) return 'find-squad';
    if (/^\/tournaments(\/|$)/.test(p)) return 'tournaments';
    if (/^\/zom-shorts(\/|$)/.test(p) || /^\/uploads(\/|$)/.test(p)) return 'zom-short';
    if (/^\/communities(\/|$)/.test(p)) return 'communities';
    if (/^\/(messages|users\/search)(\/|$)/.test(p)) return 'messages';
    if (/^\/notifications(\/|$)/.test(p)) return 'notifications';
    if (/^\/game-radar(\/|$)/.test(p)) return 'game-radar';
    if (/^\/gamer-match(\/|$)/.test(p)) return 'gamer-match';
    if (/^\/creator(\/|$)/.test(p)) return 'creator-studio';
    const feature = p.match(/^\/feature-items\/([^/]+)/);
    if (feature) {
      const key: Record<string, string> = {
        CHALLENGE: 'challenges',
        WATCH_PARTY: 'watch-party',
        VOICE_ROOM: 'voice-rooms',
        TALENT_APPLICATION: 'talent-arena',
        MARKET_LISTING: 'gaming-market',
        CLIP_BATTLE: 'clip-battle',
        STREAM_SCHEDULE: 'stream-schedule'
      };
      return key[feature[1]] || null;
    }
    return null;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const path = req.path || req.url || '';
    let key = this.moduleKey(path);
    if (!key) {
      const p = String(path).replace(/^\/api(?=\/)/, '');
      const match = p.match(/^\/feature-items\/([^/]+)\/(join|status)$/);
      if (match) {
        const item = await this.db.featureItem.findUnique({ where: { id: match[1] }, select: { kind: true } });
        const kindToKey: Record<string,string> = {
          CHALLENGE: 'challenges', WATCH_PARTY: 'watch-party', VOICE_ROOM: 'voice-rooms',
          TALENT_APPLICATION: 'talent-arena', MARKET_LISTING: 'gaming-market',
          CLIP_BATTLE: 'clip-battle', STREAM_SCHEDULE: 'stream-schedule'
        };
        key = item ? (kindToKey[item.kind] || null) : null;
      }
    }
    if (!key) return true;

    let role = 'GUEST';
    const header = String(req.headers?.authorization || '');
    if (header.startsWith('Bearer ')) {
      try {
        const token = await this.jwt.verifyAsync(header.slice(7));
        const user = await this.db.user.findUnique({
          where: { id: token.sub },
          select: { role: true, isActive: true }
        });
        if (user?.isActive) role = user.role;
      } catch {
        // The endpoint's AuthGuard returns the appropriate authentication error.
      }
    }

    const module = (await this.modules.all()).find(m => m.key === key);
    if (!module) return true; // safe rollout default until the module table is initialized
    if (role === 'OWNER') return true; // Owner can recover a disabled or hidden module
    if (!module.enabled) {
      throw new ServiceUnavailableException(module.maintenanceMessage || 'This section is temporarily unavailable.');
    }
    if (!module.visible) throw new NotFoundException('This section is not available.');
    const allowed = module.allowedRoles.split(',').map((x: string) => x.trim()).filter(Boolean);
    if (!allowed.includes(role)) throw new NotFoundException('This section is not available for this account.');
    return true;
  }
}
