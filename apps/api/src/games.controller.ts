import { Controller, Get } from '@nestjs/common';
import { PrismaService } from './prisma.service';

@Controller('games')
export class GamesController {
  constructor(private db: PrismaService) {}
  @Get() list() { return this.db.game.findMany({ orderBy: { name: 'asc' } }); }
}
