import { Body, Controller, Delete, Get, HttpException, Param, Post, Req, UseGuards, Query, Res } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { AuthGuard } from './auth.guard';
import { RateLimitGuard } from './rate-limit.guard';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto } from './auth.dto';

const COOKIE = 'nx_oauth';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @UseGuards(RateLimitGuard) @Post('register')
  register(@Body() dto: RegisterDto) { return this.auth.register(dto); }

  @UseGuards(RateLimitGuard) @Post('login')
  login(@Body() dto: LoginDto) { return this.auth.login(dto); }

  @UseGuards(RateLimitGuard) @Post('google')
  google(@Body() body: any) { return this.auth.googleSignIn(body?.credential); }

  @UseGuards(RateLimitGuard, AuthGuard) @Post('google/link')
  linkGoogle(@Req() req: any, @Body() body: any) { return this.auth.linkGoogle(req.user.sub, body?.credential); }

  @UseGuards(RateLimitGuard, AuthGuard) @Delete('connections/:provider')
  unlink(@Req() req: any, @Param('provider') provider: string, @Body() body: any) {
    return this.auth.unlink(req.user.sub, provider.toUpperCase(), body?.password);
  }

  @UseGuards(RateLimitGuard, AuthGuard) @Post('verify-email/resend')
  resend(@Req() req: any) { return this.auth.resendVerification(req.user.sub); }

  @UseGuards(RateLimitGuard) @Post('verify-email')
  verify(@Body() body: any) { return this.auth.verifyEmail(body?.token); }

  @UseGuards(RateLimitGuard) @Post('password/forgot')
  forgot(@Body() body: any) { return this.auth.forgotPassword(body?.email); }

  @UseGuards(RateLimitGuard) @Post('password/reset')
  reset(@Body() body: any) { return this.auth.resetPassword(body?.token, body?.password); }

  @UseGuards(RateLimitGuard, AuthGuard) @Post('password/change')
  change(@Req() req: any, @Body() body: any) { return this.auth.changePassword(req.user.sub, body?.currentPassword, body?.password); }

  @UseGuards(RateLimitGuard) @Get('kick/login')
  async kickLogin(@Res() res: any) {
    const browser = randomBytes(32).toString('base64url');
    try {
      const url = await this.auth.beginKick('LOGIN', undefined, browser);
      res.cookie(COOKIE, browser, {
        httpOnly: true, sameSite: 'lax', path: '/api/auth/kick', maxAge: 10 * 60 * 1000,
        secure: (process.env.KICK_REDIRECT_URI || '').startsWith('https://')
      });
      return res.redirect(url);
    } catch {
      return res.status(503).send('Kick login is not configured. Add KICK_CLIENT_ID, KICK_CLIENT_SECRET and KICK_REDIRECT_URI to the API environment.');
    }
  }

  @UseGuards(RateLimitGuard, AuthGuard) @Post('kick/link/start')
  async kickLinkStart(@Req() req: any) { return { url: await this.auth.beginKick('LINK', req.user.sub) }; }

  @UseGuards(RateLimitGuard, AuthGuard) @Post('kick/link/confirm')
  kickLinkConfirm(@Req() req: any, @Body() body: any) { return this.auth.confirmKickLink(req.user.sub, body?.token); }

  @UseGuards(RateLimitGuard, AuthGuard) @Post('kick/events/sync')
  kickSync(@Req() req: any) { return this.auth.syncKickEvents(req.user.sub); }

  @Get('kick/callback')
  async kickCallback(@Query('code') code: string, @Query('state') state: string, @Req() req: any, @Res() res: any) {
    const browser = String(req.headers.cookie || '').split(';').map((c: string) => c.trim())
      .find((c: string) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    res.clearCookie(COOKIE, { path: '/api/auth/kick' });
    try {
      return res.redirect((await this.auth.completeKick(String(code || ''), String(state || ''), browser)).redirect);
    } catch (error: any) {
      const web = (process.env.WEB_ORIGIN || 'http://localhost:3000').replace(/\/+$/, '');
      const reason = encodeURIComponent(error instanceof HttpException ? error.message : 'Kick authorization failed');
      return res.redirect(`${web}/account?oauth_error=kick&reason=${reason}`);
    }
  }

  @UseGuards(RateLimitGuard) @Post('session/exchange')
  exchange(@Body() body: any) { return this.auth.exchangeSessionTicket(String(body?.ticket || '')); }
}
