import { Controller, Get, Logger, OnModuleInit, UseGuards } from '@nestjs/common';
import { GAME_CATALOG } from './game-catalog';
import { ModuleAccessGuard } from './module-access.guard';
import { PrismaService } from './prisma.service';

@UseGuards(ModuleAccessGuard)
@Controller('games')
export class GamesController implements OnModuleInit {
  constructor(private db: PrismaService) {}

  /** Only ever inserts missing games; existing rows are never changed or removed. */
  async onModuleInit() {
    try {
      const have = await this.db.game.findMany({ select: { name: true, slug: true } });
      // Games the Owner removed stay removed.
      const removed = await this.db.auditLog.findMany({ where: { action: 'GAME_DELETED' }, select: { details: true } });
      for (const r of removed) if (r.details) have.push({ name: r.details, slug: '' });
      const names = new Set(have.map(g => g.name.toLowerCase())), slugs = new Set(have.map(g => g.slug));
      const data = GAME_CATALOG.filter(([name, slug]) => !names.has(name.toLowerCase()) && !slugs.has(slug)).map(([name, slug]) => ({ name, slug }));
      if (data.length) await this.db.game.createMany({ data, skipDuplicates: true });
    } catch (error: any) {
      new Logger('Games').warn(`Catalog not added: ${error.message}`); // the API must still start
    }
  }
  @Get() list() { return this.db.game.findMany({ orderBy: { name: 'asc' } }); }
}
