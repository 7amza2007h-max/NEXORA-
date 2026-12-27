import { CanActivate, ExecutionContext, HttpException, Injectable } from '@nestjs/common';

/** 10 attempts per IP per route per minute. In memory: each server instance counts separately. */
/** Behind the Cloudflare proxy every visitor arrives from Cloudflare. The proxy forwards the real address, trusted only with the shared secret. */
export function clientIp(req: any): string {
  const secret = process.env.PROXY_SECRET, forwarded = req.headers?.['x-nexora-client-ip'];
  return secret && forwarded && req.headers['x-nexora-proxy-secret'] === secret ? String(forwarded) : req.ip;
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  private hits = new Map<string, { n: number; until: number }>();
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const key = `${clientIp(req)}:${req.path}`, now = Date.now();
    if (this.hits.size > 10_000) {
      for (const [k, v] of this.hits) if (v.until < now) this.hits.delete(k);
    }
    const h = this.hits.get(key);
    if (!h || h.until < now) this.hits.set(key, { n: 1, until: now + 60_000 });
    else if (++h.n > 10) throw new HttpException('Too many attempts, try again in a minute', 429);
    return true;
  }
}
