import { BadRequestException, Controller, HttpCode, Post, Req, UnauthorizedException } from '@nestjs/common';
import { createVerify } from 'crypto';
import { KickService } from './kick.service';
import { PrismaService } from './prisma.service';

const MAX_AGE_MS = 60 * 60 * 1000;

@Controller('webhooks/kick')
export class KickWebhookController {
  constructor(private db: PrismaService, private kick: KickService) {}

  private valid(pem: string, signed: Buffer, signature: string) {
    return createVerify('RSA-SHA256').update(signed).verify(pem, signature, 'base64');
  }

  @Post() @HttpCode(200)
  async receive(@Req() req: any) {
    const id = String(req.headers['kick-event-message-id'] || '');
    const timestamp = String(req.headers['kick-event-message-timestamp'] || '');
    const signature = String(req.headers['kick-event-signature'] || '');
    const type = String(req.headers['kick-event-type'] || '');
    const raw: Buffer | undefined = req.rawBody;
    if (!id || id.length > 64 || !timestamp || !signature || !type || !raw) throw new UnauthorizedException('Missing Kick signature headers');

    const signed = Buffer.concat([Buffer.from(`${id}.${timestamp}.`), raw]);
    let ok = this.valid(await this.kick.publicKey(), signed, signature);
    if (!ok) ok = this.valid(await this.kick.publicKey(true), signed, signature);
    if (!ok) throw new UnauthorizedException('Invalid Kick signature');

    const sentAt = new Date(timestamp);
    if (!(Math.abs(Date.now() - sentAt.getTime()) <= MAX_AGE_MS)) throw new UnauthorizedException('Stale Kick event');
    let event: any;
    try { event = JSON.parse(raw.toString('utf8')); } catch { throw new BadRequestException('Invalid JSON'); }

    try {
      // One transaction: if handling fails, the id is not recorded and Kick's retry is processed.
      await this.db.$transaction(async tx => {
        await tx.webhookEvent.create({ data: { id, type } });
        await this.apply(tx, type, event, sentAt);
      });
    } catch (error: any) {
      if (error?.code === 'P2002' && (await this.db.webhookEvent.findUnique({ where: { id } }))) return { duplicate: true };
      throw error;
    }
    if (Math.random() < 0.01) { // ids only matter inside the one-hour freshness window
      await this.db.webhookEvent.deleteMany({ where: { receivedAt: { lt: new Date(Date.now() - 7 * 86_400_000) } } });
    }
    return { received: true };
  }

  private async apply(tx: any, type: string, event: any, sentAt: Date) {
    const externalId = String(event?.broadcaster?.user_id ?? '');
    if (!externalId) return;
    const link = await tx.connectedAccount.findFirst({
      where: { provider: 'KICK', externalId }, include: { user: { select: { id: true, username: true, isActive: true } } }
    });
    if (!link?.user.isActive) return;
    const userId = link.userId;
    const name = (x: any) => String(x?.username || 'Someone').slice(0, 60);
    const notify = (title: string, body: string) => tx.notification.create({ data: { userId, title, body } });

    if (type === 'livestream.status.updated') {
      const isLive = event.is_live === true;
      const current = await tx.stream.findFirst({ where: { creatorId: userId, source: 'KICK' } });
      if (current?.eventAt && current.eventAt > sentAt) return; // late delivery of an older state
      const slug = String(event.broadcaster.channel_slug || link.displayName || '').slice(0, 80);
      const data = {
        title: String(event.title || 'Live on Kick').slice(0, 160), platform: 'Kick',
        streamUrl: `https://kick.com/${encodeURIComponent(slug)}`, isLive, eventAt: sentAt
      };
      if (current) await tx.stream.update({ where: { id: current.id }, data });
      else await tx.stream.create({ data: { ...data, creatorId: userId, source: 'KICK' } });
      if (isLive && !current?.isLive) {
        const followers = await tx.follow.findMany({ where: { followedId: userId }, select: { followerId: true } });
        if (followers.length) {
          await tx.notification.createMany({ data: followers.map((f: any) => ({
            userId: f.followerId, title: 'Streamer is live', body: `@${link.user.username} is live: ${data.title}`
          })) });
        }
      }
    } else if (type === 'channel.followed') {
      await notify('New Kick follower', `${name(event.follower)} followed your Kick channel.`);
    } else if (type === 'channel.subscription.new') {
      await notify('New Kick subscriber', `${name(event.subscriber)} subscribed.`);
    } else if (type === 'channel.subscription.renewal') {
      await notify('Kick subscription renewed', `${name(event.subscriber)} renewed (${Number(event.duration) || 1} months).`);
    } else if (type === 'channel.subscription.gifts') {
      const gifter = event.gifter?.is_anonymous ? 'An anonymous viewer' : name(event.gifter);
      await notify('Kick gift subscriptions', `${gifter} gifted ${event.giftees?.length || 0} subscriptions.`);
    }
  }
}
