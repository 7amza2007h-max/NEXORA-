import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from './prisma.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private jwt: JwtService, private db: PrismaService) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    const header = request.headers.authorization || '';
    if (!header.startsWith('Bearer ')) throw new UnauthorizedException('Sign in required');
    try {
      const token = await this.jwt.verifyAsync(header.slice(7));
      // role and active state always come from the database, never from the token
      const user = await this.db.user.findUnique({ where: { id: token.sub } });
      if (!user || !user.isActive) throw new UnauthorizedException();
      request.user = { sub: user.id, username: user.username, role: user.role };
      return true;
    } catch { throw new UnauthorizedException('Invalid or expired session'); }
  }
}
