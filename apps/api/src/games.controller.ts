import { Controller, Get, UseGuards } from '@nestjs/common';
import { ModuleAccessGuard } from './module-access.guard';
import { PrismaService } from './prisma.service';

@UseGuards(ModuleAccessGuard)
@Controller('games')
export class GamesController {
  constructor(private db: PrismaService) {}
  @Get() list() { return this.db.game.findMany({ orderBy: { name: 'asc' } }); }
}
