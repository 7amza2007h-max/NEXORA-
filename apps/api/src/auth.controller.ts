import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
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
  @UseGuards(AuthGuard)
  @Get('me') me(@Req() req: any) {
    return { userId: req.user.sub, username: req.user.username, role: req.user.role };
  }
}
