import {
  BadRequestException, ConflictException, Injectable, Logger, UnauthorizedException
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { randomBytes, createHash } from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { PrismaService } from './prisma.service';
import { MailService } from './mail.service';
import { KickService } from './kick.service';
import { LoginDto, RegisterDto } from './auth.dto';
import { password as checkPassword } from './validate';

export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

type SessionUser = { id: string; email: string; username: string; role: string; createdAt: Date; sessionVersion: number };

@Injectable()
export class AuthService {
  private log = new Logger('Auth');
  constructor(private db: PrismaService, private jwt: JwtService, private mail: MailService, private kick: KickService) {}

  private async session(user: SessionUser) {
    const accessToken = await this.jwt.signAsync({ sub: user.id, v: user.sessionVersion });
    const { id, email, username, role, createdAt } = user;
    return { accessToken, user: { id, email, username, role, createdAt } };
  }

  private config(name: string): string {
    const value = (process.env[name] ?? '').trim();
    if (!value) throw new BadRequestException(`${name} is not configured on the API server`);
    return value;
  }

  private web() { return this.config('WEB_ORIGIN').replace(/\/+$/, ''); }

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase().trim();
    const username = dto.username.trim();
    checkPassword(dto.password);
    const exists = await this.db.user.findFirst({
      where: { OR: [{ email }, { username: { equals: username, mode: 'insensitive' } }] }
    });
    if (exists) throw new ConflictException('Email or username is already in use');
    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = await this.db.user.create({
      data: { email, username, passwordHash, profile: { create: {} }, levels: { create: {} } }
    });
    if (this.mail.configured) {
      await this.sendVerification(user.id, email).catch(e => this.log.warn(`Verification email failed: ${e.message}`));
    }
    return this.session(user);
  }

  async login(dto: LoginDto) {
    const user = await this.db.user.findUnique({ where: { email: dto.email.toLowerCase().trim() } });
    if (!user || !user.isActive || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return this.session(user);
  }

  // ---------- email verification and password recovery ----------

  private async issueEmailToken(userId: string, purpose: 'VERIFY' | 'RESET', minutes: number) {
    const token = randomBytes(32).toString('base64url');
    await this.db.emailToken.deleteMany({ where: { userId, purpose } });
    await this.db.emailToken.create({
      data: { userId, purpose, tokenHash: sha256(token), expiresAt: new Date(Date.now() + minutes * 60_000) }
    });
    return token;
  }

  private async consumeEmailToken(token: unknown, purpose: 'VERIFY' | 'RESET') {
    const invalid = () => new UnauthorizedException('This link is invalid or has expired');
    if (typeof token !== 'string' || !token || token.length > 128) throw invalid();
    const row = await this.db.emailToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
    if (!row || row.purpose !== purpose) throw invalid();
    const used = await this.db.emailToken.deleteMany({ where: { id: row.id } });
    if (!used.count || row.expiresAt < new Date() || !row.user.isActive) throw invalid();
    return row.user;
  }

  async sendVerification(userId: string, email: string) {
    this.mail.assertConfigured();
    const link = `${this.web()}/account#verify_token=${await this.issueEmailToken(userId, 'VERIFY', 24 * 60)}`;
    await this.mail.send(email, 'Verify your NEXORA email', link, 'Confirm your email address for NEXORA:');
  }

  async resendVerification(userId: string) {
    const user = await this.db.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.emailVerifiedAt) return { alreadyVerified: true };
    await this.sendVerification(user.id, user.email);
    return { sent: true };
  }

  async verifyEmail(token: unknown) {
    const user = await this.consumeEmailToken(token, 'VERIFY');
    await this.db.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
    return { verified: true };
  }

  async forgotPassword(email: unknown) {
    this.mail.assertConfigured();
    const user = typeof email === 'string'
      ? await this.db.user.findUnique({ where: { email: email.toLowerCase().trim() } }) : null;
    if (user?.isActive) {
      const link = `${this.web()}/account#reset_token=${await this.issueEmailToken(user.id, 'RESET', 30)}`;
      await this.mail.send(user.email, 'Reset your NEXORA password', link, 'Set a new password (the link works for 30 minutes):')
        .catch(e => this.log.warn(`Reset email failed: ${e.message}`));
    }
    return { sent: true }; // same answer whether or not the account exists
  }

  async resetPassword(token: unknown, next: unknown) {
    const value = checkPassword(next);
    const user = await this.consumeEmailToken(token, 'RESET');
    // An account that never proved ownership of its email may have been pre-registered by someone else:
    // the real owner of the mailbox also drops any sign-in methods attached before this point.
    if (!user.emailVerifiedAt && user.role === 'USER') {
      await this.db.connectedAccount.deleteMany({ where: { userId: user.id } });
    }
    const updated = await this.db.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(value, 12), emailVerifiedAt: new Date(), sessionVersion: { increment: 1 } }
    });
    return this.session(updated);
  }

  async changePassword(userId: string, current: unknown, next: unknown) {
    const value = checkPassword(next);
    const user = await this.db.user.findUniqueOrThrow({ where: { id: userId } });
    if (typeof current !== 'string' || !(await bcrypt.compare(current, user.passwordHash))) {
      throw new UnauthorizedException('Current password is incorrect');
    }
    const updated = await this.db.user.update({
      where: { id: userId }, data: { passwordHash: await bcrypt.hash(value, 12), sessionVersion: { increment: 1 } }
    });
    return this.session(updated);
  }

  // ---------- external accounts ----------

  private async uniqueUsername(candidate: string) {
    const base = (candidate || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18);
    let username = base.length >= 3 ? base : 'gamer';
    while (await this.db.user.findFirst({ where: { username: { equals: username, mode: 'insensitive' } } })) {
      username = `${base || 'gamer'}_${randomBytes(2).toString('hex')}`;
    }
    return username;
  }

  private async oauthUser(provider: 'GOOGLE' | 'KICK', externalId: string, email: string, displayName: string, avatarUrl?: string) {
    const linked = await this.db.connectedAccount.findFirst({ where: { provider, externalId }, include: { user: true } });
    if (linked) {
      if (!linked.user.isActive) throw new UnauthorizedException('This NEXORA account is disabled');
      await this.db.connectedAccount.update({ where: { id: linked.id }, data: { displayName: displayName.slice(0, 120) } });
      return linked.user;
    }
    const normalizedEmail = email.toLowerCase().trim();
    if (!normalizedEmail) throw new BadRequestException(`${provider} did not return an email address. Use another sign-in method.`);
    const existing = await this.db.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      if (!existing.isActive) throw new UnauthorizedException('This NEXORA account is disabled');
      // Attach by email only when both sides have proved ownership of the address.
      if (provider !== 'GOOGLE' || !existing.emailVerifiedAt) {
        throw new ConflictException(`An account with this email already exists. Sign in to it, then link ${provider} from Settings.`);
      }
      if (await this.db.connectedAccount.findUnique({ where: { userId_provider: { userId: existing.id, provider } } })) {
        throw new ConflictException(`A different ${provider} account is already linked to this NEXORA account.`);
      }
      await this.db.connectedAccount.create({ data: { userId: existing.id, provider, externalId, displayName: displayName.slice(0, 120) } });
      return existing;
    }
    return this.db.user.create({
      data: {
        email: normalizedEmail,
        username: await this.uniqueUsername(displayName || normalizedEmail.split('@')[0]),
        passwordHash: await bcrypt.hash(randomBytes(32).toString('hex'), 12),
        emailVerifiedAt: provider === 'GOOGLE' ? new Date() : null,
        profile: { create: avatarUrl ? { avatarUrl } : {} },
        levels: { create: {} },
        connectedAccounts: { create: { provider, externalId, displayName: displayName.slice(0, 120) } }
      }
    });
  }

  private async googlePayload(credential: unknown) {
    const clientId = this.config('GOOGLE_CLIENT_ID');
    if (typeof credential !== 'string' || !credential || credential.length > 10000) {
      throw new BadRequestException('Google credential is missing or invalid');
    }
    let payload;
    try {
      payload = (await new OAuth2Client(clientId).verifyIdToken({ idToken: credential, audience: clientId })).getPayload();
    } catch {
      throw new UnauthorizedException('Google sign-in could not be verified');
    }
    if (!payload?.sub || !payload.email || payload.email_verified !== true) {
      throw new UnauthorizedException('Google account email is not verified');
    }
    return payload as typeof payload & { email: string };
  }

  async googleSignIn(credential: unknown) {
    const p = await this.googlePayload(credential);
    return this.session(await this.oauthUser('GOOGLE', p.sub, p.email, p.name || p.email.split('@')[0], p.picture));
  }

  async linkGoogle(userId: string, credential: unknown) {
    const p = await this.googlePayload(credential);
    const taken = await this.db.connectedAccount.findFirst({ where: { provider: 'GOOGLE', externalId: p.sub } });
    if (taken && taken.userId !== userId) throw new ConflictException('This Google account is linked to another NEXORA account');
    const displayName = String(p.name || p.email).slice(0, 120);
    await this.db.connectedAccount.upsert({
      where: { userId_provider: { userId, provider: 'GOOGLE' } },
      create: { userId, provider: 'GOOGLE', externalId: p.sub, displayName },
      update: { externalId: p.sub, displayName }
    });
    await this.db.user.updateMany({
      where: { id: userId, email: p.email.toLowerCase(), emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() }
    });
    await this.db.auditLog.create({ data: { actorId: userId, action: 'GOOGLE_ACCOUNT_LINKED', targetType: 'User', targetId: userId } });
    return { linked: true };
  }

  async unlink(userId: string, provider: string, currentPassword: unknown) {
    if (!['GOOGLE', 'KICK'].includes(provider)) throw new BadRequestException('Unknown provider');
    const user = await this.db.user.findUniqueOrThrow({ where: { id: userId }, include: { connectedAccounts: true } });
    if (provider === 'KICK' && user.role === 'CREATOR') {
      throw new BadRequestException('Streamer approval depends on your Kick account. Contact support to change it.');
    }
    const other = user.connectedAccounts.some(a => a.provider !== provider);
    if (!other && !(typeof currentPassword === 'string' && await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw new BadRequestException('Enter your password to unlink your only external account. Use "Forgot password" if you never set one.');
    }
    const removed = await this.db.connectedAccount.deleteMany({ where: { userId, provider } });
    if (removed.count) {
      await this.db.auditLog.create({ data: { actorId: userId, action: `${provider}_ACCOUNT_UNLINKED`, targetType: 'User', targetId: userId } });
    }
    return { unlinked: removed.count };
  }

  // ---------- Kick OAuth ----------

  async beginKick(intent: 'LOGIN' | 'LINK', userId?: string, browser?: string) {
    const clientId = this.config('KICK_CLIENT_ID');
    const redirectUri = this.config('KICK_REDIRECT_URI');
    const state = randomBytes(32).toString('hex');
    const verifier = randomBytes(48).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    await this.db.oAuthState.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    await this.db.oAuthState.create({
      data: {
        state, provider: 'KICK', codeVerifier: verifier, intent, userId: userId || null,
        browserHash: browser ? sha256(browser) : null, expiresAt: new Date(Date.now() + 10 * 60 * 1000)
      }
    });
    const url = new URL('https://id.kick.com/oauth/authorize');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('scope', 'user:read channel:read events:subscribe');
    url.searchParams.set('state', state);
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('code_challenge_method', 'S256');
    return url.toString();
  }

  /** Link tickets use their own secret so they can never be accepted as a session token. */
  private linkSecret() { return `${process.env.JWT_SECRET}:kick-link`; }

  async completeKick(code: string, state: string, browser?: string) {
    if (!code || !state || code.length > 4096 || state.length > 256) throw new BadRequestException('Invalid Kick callback');
    const saved = await this.db.oAuthState.findUnique({ where: { state } });
    const expired = new UnauthorizedException('Kick authorization state expired or invalid');
    if (!saved || saved.provider !== 'KICK') throw expired;
    const claimed = await this.db.oAuthState.deleteMany({ where: { id: saved.id } });
    if (!claimed.count || saved.expiresAt < new Date()) throw expired;
    // Sign-in must finish in the same browser that started it.
    if (saved.intent === 'LOGIN' && (!browser || sha256(browser) !== saved.browserHash)) throw expired;

    const tokenResponse = await fetch('https://id.kick.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'authorization_code', code, client_id: this.config('KICK_CLIENT_ID'),
        client_secret: this.config('KICK_CLIENT_SECRET'), redirect_uri: this.config('KICK_REDIRECT_URI'),
        code_verifier: saved.codeVerifier
      }),
      // Do not let a stalled provider request keep the OAuth callback open indefinitely.
      signal: AbortSignal.timeout(8_000)
    });
    if (!tokenResponse.ok) throw new UnauthorizedException('Kick token exchange failed');
    const tokens: any = await tokenResponse.json();
    if (!tokens.access_token) throw new UnauthorizedException('Kick did not return an access token');
    const profileResponse = await fetch('https://api.kick.com/public/v1/users', {
      headers: { Authorization: `Bearer ${tokens.access_token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(8_000)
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
      // Nothing is linked yet: the signed-in owner of the request has to confirm it from the web app.
      const link = await this.jwt.signAsync({ sub: saved.userId, externalId, displayName }, { secret: this.linkSecret(), expiresIn: '5m' });
      return { redirect: `${this.web()}/creator#kick_link=${link}` };
    }
    const user = await this.oauthUser('KICK', externalId, email, displayName, avatar);
    const ticket = randomBytes(32).toString('base64url');
    await this.db.sessionTicket.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    await this.db.sessionTicket.create({ data: { ticket, userId: user.id, expiresAt: new Date(Date.now() + 60 * 1000) } });

    // Keep the sign-in callback focused on authentication. Subscribing to Kick events
    // makes several additional network requests and must not delay the user's login.
    // Event subscriptions can be started after login from Settings > Kick > Refresh events.
    return { redirect: `${this.web()}/account#session_ticket=${encodeURIComponent(ticket)}&provider=kick` };
  }

  async confirmKickLink(userId: string, link: unknown) {
    let data: any;
    try { data = await this.jwt.verifyAsync(String(link || ''), { secret: this.linkSecret() }); }
    catch { throw new UnauthorizedException('The Kick link request expired. Start again.'); }
    if (data.sub !== userId) throw new UnauthorizedException('This Kick link request belongs to a different NEXORA account');
    const { externalId, displayName } = data;
    const taken = await this.db.connectedAccount.findFirst({ where: { provider: 'KICK', externalId } });
    if (taken && taken.userId !== userId) throw new ConflictException('This Kick account is already linked to another NEXORA account');
    const current = await this.db.connectedAccount.findUnique({ where: { userId_provider: { userId, provider: 'KICK' } } });
    if (current && current.externalId !== externalId) {
      throw new ConflictException('A different Kick account is already linked. Unlink it first.');
    }
    await this.db.connectedAccount.upsert({
      where: { userId_provider: { userId, provider: 'KICK' } },
      create: { userId, provider: 'KICK', externalId, displayName },
      update: { displayName }
    });
    await this.db.auditLog.create({ data: { actorId: userId, action: 'KICK_ACCOUNT_LINKED', targetType: 'ConnectedAccount', targetId: externalId } });
    return { linked: true, eventsSubscribed: await this.kick.subscribe(externalId) };
  }

  async syncKickEvents(userId: string) {
    const link = await this.db.connectedAccount.findUnique({ where: { userId_provider: { userId, provider: 'KICK' } } });
    if (!link) throw new BadRequestException('Link a Kick account first');
    return { eventsSubscribed: await this.kick.subscribe(link.externalId) };
  }

  async exchangeSessionTicket(ticket: string) {
    if (!ticket || ticket.length > 128) throw new BadRequestException('Invalid session ticket');
    const row = await this.db.sessionTicket.findUnique({ where: { ticket } });
    const expired = new UnauthorizedException('Login ticket expired');
    if (!row) throw expired;
    const used = await this.db.sessionTicket.deleteMany({ where: { id: row.id } });
    if (!used.count || row.expiresAt < new Date()) throw expired;
    const user = await this.db.user.findUnique({ where: { id: row.userId } });
    if (!user || !user.isActive) throw new UnauthorizedException('Account is unavailable');
    return this.session(user);
  }
}
