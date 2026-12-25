import { CanActivate, ExecutionContext, HttpException, Injectable } from '@nestjs/common';

/** 10 attempts per IP per route per minute. In memory: each server instance counts separately. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private hits = new Map<string, { n: number; until: number }>();
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const key = `${req.ip}:${req.path}`, now = Date.now();
    if (this.hits.size > 10_000) {
      for (const [k, v] of this.hits) if (v.until < now) this.hits.delete(k);
    }
    const h = this.hits.get(key);
    if (!h || h.until < now) this.hits.set(key, { n: 1, until: now + 60_000 });
    else if (++h.n > 10) throw new HttpException('Too many attempts, try again in a minute', 429);
    return true;
  }
}
