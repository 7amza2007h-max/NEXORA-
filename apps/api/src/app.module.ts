import 'dotenv/config';
import { Module, Controller, Get } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { CreatorApplicationController } from './creator-application.controller';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { GamesController } from './games.controller';
import { PlatformController } from './platform.controller';
import { PrismaService } from './prisma.service';

function jwtSecret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32 || s.startsWith('replace_')) throw new Error('Set JWT_SECRET (32+ random chars) in apps/api/.env');
  return s;
}

@Controller()
class HealthController {
  @Get('health') health() {
    return { status: 'ok', service: 'nexora-api', version: '0.4.0', timestamp: new Date().toISOString() };
  }
}

@Module({
  imports: [JwtModule.register({
    secret: jwtSecret(),
    signOptions: { expiresIn: '7d' }
  })],
  controllers: [HealthController, AuthController, GamesController, PlatformController, CreatorApplicationController],
  providers: [PrismaService, AuthService]
})
export class AppModule {}
