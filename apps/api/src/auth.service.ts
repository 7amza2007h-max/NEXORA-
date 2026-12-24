import {
  BadRequestException, ConflictException, Injectable, UnauthorizedException
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { randomBytes, createHash } from 'crypto';
import { OAuth2Client } from 'google-auth-library';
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
      data: { email, username, passwordHash, profile: { create: {} }, levels: { create: {} } },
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
    const accessToken = await this.jwt.signAsync({ sub: user.id });
    return { accessToken, user };
  }

  private config(name: string): string {
  const value = (process.env[name] ?? '').trim();
  if (!value) throw new BadRequestException(`${name} is not configured on the API server`);
  return value;
}

  private async uniqueUsername(candidate: string, suffix: string) {
    const base = (candidate || 'gamer').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18) || 'gamer';
    let username = base;
    let n = 0;
    while (await this.db.user.findUnique({ where: { username } })) {
      n += 1;
      username = `${base}_${suffix.slice(-5)}${n > 1 ? n : ''}`.slice(0, 24);
    }
    return username;
  }

  private async oauthUser(provider: 'GOOGLE'|'KICK', externalId: string, email: string, displayName: string, avatarUrl?: string) {
    const linked = await this.db.connectedAccount.findFirst({
      where: { provider, externalId }, include: { user: true }
    });
    if (linked) {
      if (!linked.user.isActive) throw new UnauthorizedException('This NEXORA account is disabled');
      await this.db.connectedAccount.update({
        where: { id: linked.id }, data: { displayName: displayName.slice(0, 120) }
      });
      return linked.user;
    }
    const normalizedEmail = email.toLowerCase().trim();
    if (!normalizedEmail) throw new BadRequestException(`${provider} did not return an email address. Use another sign-in method.`);
    let user = await this.db.user.findUnique({ where: { email: normalizedEmail } });
    if (!user) {
      const username = await this.uniqueUsername(displayName || normalizedEmail.split('@')[0], externalId);
      const passwordHash = await bcrypt.hash(randomBytes(32).toString('hex'), 12);
      user = await this.db.user.create({
        data: {
          email: normalizedEmail, username, passwordHash,
          profile: { create: avatarUrl ? { avatarUrl } : {} },
          levels: { create: {} }
        }
      });
    } else if (!user.isActive) {
      throw new UnauthorizedException('This NEXORA account is disabled');
    }
    const existingForUser = await this.db.connectedAccount.findUnique({
      where: { userId_provider: { userId: user.id, provider } }
    });
    if (existingForUser && existingForUser.externalId !== externalId) {
      throw new ConflictException(`A different ${provider} account is already linked to this NEXORA account. Sign in and manage linked accounts first.`);
    }
    if (!existingForUser) {
      await this.db.connectedAccount.create({
        data: { userId: user.id, provider, externalId, displayName: displayName.slice(0, 120) }
      });
    }
    return user;
  }

  async googleSignIn(credential: string) {
    const clientId = this.config('GOOGLE_CLIENT_ID');
    if (!credential || credential.length > 10000) throw new BadRequestException('Google credential is missing or invalid');
    const client = new OAuth2Client(clientId);
    const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
    const payload = ticket.getPayload();
    if (!payload?.sub || !payload.email || payload.email_verified !== true) {
      throw new UnauthorizedException('Google account email is not verified');
    }
    const user = await this.oauthUser('GOOGLE', payload.sub, payload.email, payload.name || payload.email.split('@')[0], payload.picture);
    return this.session({ id: user.id, email: user.email, username: user.username, role: user.role, createdAt: user.createdAt });
  }

  async beginKick(intent: 'LOGIN'|'LINK', userId?: string) {
    const clientId = this.config('KICK_CLIENT_ID');
    const redirectUri = this.config('KICK_REDIRECT_URI');
    const state = randomBytes(32).toString('hex');
    const verifier = randomBytes(48).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    await this.db.oAuthState.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    await this.db.oAuthState.create({
      data: { state, provider: 'KICK', codeVerifier: verifier, intent, userId: userId || null,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000) }
    });
    const url = new URL('https://id.kick.com/oauth/authorize');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('redirect_uri', redirectUri);
url.searchParams.set(
  'scope',
  'user:read channel:read events:subscribe'
);    url.searchParams.set('state', state);
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('code_challenge_method', 'S256');
    return url.toString();
  }

  async completeKick(code: string, state: string) {
    if (!code || !state || code.length > 4096 || state.length > 256) throw new BadRequestException('Invalid Kick callback');
    const saved = await this.db.oAuthState.findUnique({ where: { state } });
    if (!saved || saved.provider !== 'KICK' || saved.expiresAt < new Date()) {
      if (saved) await this.db.oAuthState.delete({ where: { id: saved.id } });
      throw new UnauthorizedException('Kick authorization state expired or invalid');
    }
    await this.db.oAuthState.delete({ where: { id: saved.id } });
    const clientId = this.config('KICK_CLIENT_ID');
    const clientSecret = this.config('KICK_CLIENT_SECRET');
    const redirectUri = this.config('KICK_REDIRECT_URI');
    const tokenResponse = await fetch('https://id.kick.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'authorization_code', code, client_id: clientId, client_secret: clientSecret,
        redirect_uri: redirectUri, code_verifier: saved.codeVerifier
      })
    });
    if (!tokenResponse.ok) throw new UnauthorizedException('Kick token exchange failed');
    const tokens: any = await tokenResponse.json();
    if (!tokens.access_token) throw new UnauthorizedException('Kick did not return an access token');
    const profileResponse = await fetch('https://api.kick.com/public/v1/users', {
      headers: { Authorization: `Bearer ${tokens.access_token}`, Accept: 'application/json' }
    });
    if (!profileResponse.ok) throw new UnauthorizedException('Could not verify your Kick profile');
    const raw: any = await profileResponse.json();
    const person = Array.isArray(raw?.data) ? raw.data[0] : raw?.data;
    const externalId = String(person?.user_id ?? person?.id ?? '');
    const displayName = String(person?.name ?? person?.username ?? '');
    const email = String(person?.email ?? '');
    const avatar = typeof person?.profile_picture === 'string' ? person.profile_picture : undefined;
    if (!externalId || !displayName) throw new UnauthorizedException('Kick profile response was incomplete');

    if (saved.intent === 'LINK') {
      if (!saved.userId) throw new UnauthorizedException('Link session is invalid');
      const owner = await this.db.user.findUnique({ where: { id: saved.userId } });
      if (!owner || !owner.isActive) throw new UnauthorizedException('NEXORA account is unavailable');
      const alreadyLinked = await this.db.connectedAccount.findFirst({ where: { provider: 'KICK', externalId } });
      if (alreadyLinked && alreadyLinked.userId !== owner.id) throw new ConflictException('This Kick account is already linked to another NEXORA account');
      const currentKick = await this.db.connectedAccount.findUnique({
        where: { userId_provider: { userId: owner.id, provider: 'KICK' } }
      });
      if (currentKick && currentKick.externalId !== externalId) {
        throw new ConflictException('A different Kick account is already linked. Contact platform support to change it.');
      }
      await this.db.connectedAccount.upsert({
        where: { userId_provider: { userId: owner.id, provider: 'KICK' } },
        create: { userId: owner.id, provider: 'KICK', externalId, displayName },
        update: { externalId, displayName }
      });
      await this.db.auditLog.create({
        data: { actorId: owner.id, action: 'KICK_ACCOUNT_LINKED', targetType: 'ConnectedAccount', targetId: externalId }
      });
      return { intent: 'LINK', redirect: `${this.config('WEB_ORIGIN').replace(/\/$/, '')}/creator?kickLinked=1` };
    }
    const user = await this.oauthUser('KICK', externalId, email, displayName, avatar);
    const ticket = randomBytes(32).toString('base64url');
    await this.db.sessionTicket.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    await this.db.sessionTicket.create({
      data: { ticket, userId: user.id, expiresAt: new Date(Date.now() + 60 * 1000) }
    });
    return { intent: 'LOGIN', redirect: `${this.config('WEB_ORIGIN').replace(/\/$/, '')}/account#session_ticket=${encodeURIComponent(ticket)}&provider=kick` };
  }

  async exchangeSessionTicket(ticket: string) {
    if (!ticket || ticket.length > 128) throw new BadRequestException('Invalid session ticket');
    const row = await this.db.sessionTicket.findUnique({ where: { ticket } });
    if (!row || row.expiresAt < new Date()) {
      if (row) await this.db.sessionTicket.delete({ where: { id: row.id } });
      throw new UnauthorizedException('Login ticket expired');
    }
    const user = await this.db.user.findUnique({ where: { id: row.userId } });
    await this.db.sessionTicket.delete({ where: { id: row.id } });
    if (!user || !user.isActive) throw new UnauthorizedException('Account is unavailable');
    return this.session({ id: user.id, email: user.email, username: user.username, role: user.role, createdAt: user.createdAt });
  }
}
