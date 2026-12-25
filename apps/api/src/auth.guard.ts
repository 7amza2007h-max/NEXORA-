import { CanActivate, ExecutionContext, Injectable, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from './prisma.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private jwt: JwtService, private db: PrismaService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    const header = request.headers.authorization || '';
    if (!header.startsWith('Bearer ')) throw new UnauthorizedException('Sign in required');

    let token: any;
    try {
      token = await this.jwt.verifyAsync(header.slice(7));
    } catch {
      throw new UnauthorizedException('Invalid or expired session');
    }

    const user = await this.db.user.findUnique({
      where: { id: token.sub },
      include: {
        creatorProfile: { select: { status: true } },
        adminPermissions: { where: { revokedAt: null }, select: { permission: true } }
      }
    });
    if (!user || !user.isActive) throw new UnauthorizedException('Account is unavailable');
    if ((token.v ?? 0) !== user.sessionVersion) throw new UnauthorizedException('Invalid or expired session');

    if (user.role === 'CREATOR' && user.creatorProfile?.status !== 'ACTIVE') {
      throw new ForbiddenException('Creator access is suspended or not approved.');
    }

    request.user = {
      sub: user.id,
      username: user.username,
      role: user.role,
      adminPermissions: user.role === 'ADMIN' ? user.adminPermissions.map(x => x.permission) : []
    };
    return true;
  }
}
