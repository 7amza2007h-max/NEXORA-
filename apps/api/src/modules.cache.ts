import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma.service';

const TTL_MS = 10_000;

/** Section settings are read on almost every request and rarely change. */
@Injectable()
export class ModulesCache {
  private rows: any[] | null = null;
  private until = 0;
  constructor(private db: PrismaService) {}

  async all(): Promise<any[]> {
    if (!this.rows || Date.now() > this.until) {
      this.rows = await this.db.platformModule.findMany({ orderBy: { sortOrder: 'asc' } });
      this.until = Date.now() + TTL_MS;
    }
    return this.rows!;
  }

  clear() { this.rows = null; }
}
