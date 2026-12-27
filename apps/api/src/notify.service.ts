import { Injectable, Logger } from '@nestjs/common';
import * as webpush from 'web-push';
import { PrismaService } from './prisma.service';

export type Message = { title: string; body: string; url?: string };
export type FollowPref = 'nLive' | 'nCategory' | 'nTitle' | 'nShorts' | 'nTournaments' | 'nAnnouncements' | 'nSchedule';

const BATCH = 100;

/**
 * One place for "tell these people": an in-app notification row plus a web push to their devices.
 * Push is best effort and is awaited, because a serverless instance freezes once the response is sent.
 */
@Injectable()
export class NotifyService {
  private log = new Logger('Notify');
  constructor(private db: PrismaService) {}

  publicKey() {
    return process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY ? process.env.VAPID_PUBLIC_KEY : null;
  }

  async followerIds(creatorId: string, pref: FollowPref, game?: string) {
    const rows = await this.db.follow.findMany({ where: { followedId: creatorId, [pref]: true }, select: { followerId: true, games: true } });
    const wanted = (games: string[]) => !game || !games?.length || games.some(g => g.toLowerCase() === game.toLowerCase());
    return rows.filter(r => wanted(r.games)).map(r => r.followerId);
  }

  async send(userIds: string[], message: Message) {
    const ids = [...new Set(userIds)];
    if (!ids.length) return 0;
    await this.db.notification.createMany({ data: ids.map(userId => ({ userId, title: message.title, body: message.body, url: message.url })) });
    await this.push(ids, message);
    return ids.length;
  }

  /** Device delivery only, for callers that already wrote the notification rows (e.g. inside a transaction). */
  async push(userIds: string[], message: Message) {
    const key = this.publicKey();
    if (!key || !userIds.length) return;
    try {
      const subs = await this.db.pushSubscription.findMany({ where: { userId: { in: userIds }, user: { isActive: true } } });
      const options = {
        vapidDetails: { subject: process.env.VAPID_SUBJECT || 'mailto:admin@example.com', publicKey: key, privateKey: process.env.VAPID_PRIVATE_KEY! },
        TTL: 3600, timeout: 5000
      };
      const payload = JSON.stringify({ title: message.title, body: message.body.slice(0, 300), url: message.url || '/#Notifications' });
      const dead: string[] = [];
      for (let i = 0; i < subs.length; i += BATCH) {
        await Promise.all(subs.slice(i, i + BATCH).map(s =>
          webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, options)
            .catch((e: any) => { if (e?.statusCode === 404 || e?.statusCode === 410) dead.push(s.id); else this.log.warn(`Push failed: ${e?.statusCode || e?.message}`); })));
      }
      if (dead.length) await this.db.pushSubscription.deleteMany({ where: { id: { in: dead } } });
    } catch (error: any) {
      this.log.warn(`Push skipped: ${error.message}`); // the in-app notification already exists
    }
  }
}
