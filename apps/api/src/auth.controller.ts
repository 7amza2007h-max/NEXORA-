import { Body, Controller, Get, Post, Req, UseGuards, Query, Res } from '@nestjs/common';
import { AuthGuard } from './auth.guard';
import { RateLimitGuard } from './rate-limit.guard';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto } from './auth.dto';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}
  @UseGuards(RateLimitGuard)
  @Post('register') register(@Body() dto: RegisterDto) { return this.auth.register(dto); }
  @UseGuards(RateLimitGuard)
  @Post('login') login(@Body() dto: LoginDto) { return this.auth.login(dto); }
  @UseGuards(RateLimitGuard)
  @Post('google')
  google(@Body() body: any) {
    return this.auth.googleSignIn(String(body.credential || ''));
  }

  @UseGuards(RateLimitGuard)
  @Get('kick/login')
  async kickLogin(@Res() res: any) {
    try { return res.redirect(await this.auth.beginKick('LOGIN')); }
    catch { return res.status(503).send('Kick login is not configured. Add KICK_CLIENT_ID, KICK_CLIENT_SECRET and KICK_REDIRECT_URI to the API environment.'); }
  }

  @UseGuards(RateLimitGuard, AuthGuard)
  @Post('kick/link/start')
  async kickLinkStart(@Req() req: any) {
    return { url: await this.auth.beginKick('LINK', req.user.sub) };
  }

  @Get('kick/callback')
  async kickCallback(@Query('code') code: string, @Query('state') state: string, @Res() res: any) {
    try {
      const result = await this.auth.completeKick(code, state);
      return res.redirect(result.redirect);
    } catch (error: any) {
      const web = process.env.WEB_ORIGIN || 'http://localhost:3000';
      const reason = encodeURIComponent(error?.message || 'Kick authorization failed');
      return res.redirect(`${web.replace(/\/$/, '')}/account?oauth_error=kick&reason=${reason}`);
    }
  }

  @UseGuards(RateLimitGuard)
  @Post('session/exchange')
  exchange(@Body() body: any) {
    return this.auth.exchangeSessionTicket(String(body.ticket || ''));
  }

  @UseGuards(AuthGuard)
  @Get('me') me(@Req() req: any) {
    return { userId: req.user.sub, username: req.user.username, role: req.user.role };
  }
}
