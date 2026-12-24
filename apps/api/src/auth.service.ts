import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from './prisma.service';
import { LoginDto, RegisterDto } from './auth.dto';

@Injectable()
export class AuthService {
  constructor(private db: PrismaService, private jwt: JwtService) {}

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase().trim();
    const username = dto.username.trim();
    const exists = await this.db.user.findFirst({ where: { OR: [{ email }, { username }] } });
    if (exists) throw new ConflictException('Email or username is already in use');
    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = await this.db.user.create({
      data: {
        email, username, passwordHash,
        profile: { create: {} },
        levels: { create: {} }
      },
      select: { id: true, email: true, username: true, role: true, createdAt: true }
    });
    return this.session(user);
  }

  async login(dto: LoginDto) {
    const user = await this.db.user.findUnique({ where: { email: dto.email.toLowerCase().trim() } });
    if (!user || !user.isActive || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return this.session({ id: user.id, email: user.email, username: user.username, role: user.role, createdAt: user.createdAt });
  }

  private async session(user: {id:string; email:string; username:string; role:string; createdAt:Date}) {
    const accessToken = await this.jwt.signAsync({ sub: user.id, username: user.username, role: user.role });
    return { accessToken, user };
  }
}
