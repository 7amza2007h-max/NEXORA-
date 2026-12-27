import { BadRequestException, Controller, HttpCode, Post, Req, UnauthorizedException } from '@nestjs/common';
import { createVerify } from 'crypto';
import { KickService } from './kick.service';
import { PrismaService } from './prisma.service';
import { FollowPref, Message, NotifyService } from './notify.service';

const MAX_AGE_MS = 60 * 60 * 1000;
// A dropped connection or a category flip-flop must not spam followers.
const COOLDOWN_MS = 10 * 60 * 1000;

type Outbox = { userIds: string[]; message: Message }[];

@Controller('webhooks/kick')
export class KickWebhookController {
  constructor(private db: PrismaService, private kick: KickService, private notify: NotifyService) {}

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

    let outbox: Outbox = [];
    try {
      // One transaction: if handling fails, the id is not recorded and Kick's retry is processed.
      await this.db.$transaction(async tx => {
        await tx.webhookEvent.create({ data: { id, type } });
        outbox = await this.apply(tx, type, event, sentAt);
      });
    } catch (error: any) {
      if (error?.code === 'P2002' && (await this.db.webhookEvent.findUnique({ where: { id } }))) return { duplicate: true };
      throw error;
    }
    for (const item of outbox) await this.notify.push(item.userIds, item.message);
    if (Math.random() < 0.01) { // ids only matter inside the one-hour freshness window
      await this.db.webhookEvent.deleteMany({ where: { receivedAt: { lt: new Date(Date.now() - 7 * 86_400_000) } } });
    }
    return { received: true };
  }

  private async apply(tx: any, type: string, event: any, sentAt: Date): Promise<Outbox> {
    const outbox: Outbox = [];
    const externalId = String(event?.broadcaster?.user_id ?? '');
    if (!externalId) return outbox;
    const link = await tx.connectedAccount.findFirst({
      where: { provider: 'KICK', externalId }, include: { user: { select: { id: true, username: true, isActive: true } } }
    });
    if (!link?.user.isActive) return outbox;
    const userId = link.userId;
    const username = link.user.username;
    const url = `/streamer?u=${encodeURIComponent(username)}`;
    const name = (x: any) => String(x?.username || 'Someone').slice(0, 60);
    const tell = async (userIds: string[], message: Message) => {
      if (!userIds.length) return;
      await tx.notification.createMany({ data: userIds.map(id => ({ userId: id, title: message.title, body: message.body, url: message.url })) });
      outbox.push({ userIds, message });
    };
    const followers = async (pref: FollowPref, game?: string | null) => {
      const rows = await tx.follow.findMany({ where: { followedId: userId, [pref]: true }, select: { followerId: true, games: true } });
      return rows.filter((r: any) => !game || !r.games?.length || r.games.some((g: string) => g.toLowerCase() === game.toLowerCase()))
        .map((r: any) => r.followerId as string);
    };
    const notify = (title: string, body: string) => tell([userId], { title, body });
    const slug = String(event.broadcaster.channel_slug || link.displayName || '').slice(0, 80);
    const streamUrl = `https://kick.com/${encodeURIComponent(slug)}`;

    if (type === 'livestream.status.updated') {
      const isLive = event.is_live === true;
      const current = await tx.stream.findFirst({ where: { creatorId: userId, source: 'KICK' } });
      if (current?.eventAt && current.eventAt > sentAt) return outbox; // late delivery of an older state
      const data = { title: String(event.title || 'Live on Kick').slice(0, 160), platform: 'Kick', streamUrl, isLive, eventAt: sentAt };
      if (current) await tx.stream.update({ where: { id: current.id }, data });
      else await tx.stream.create({ data: { ...data, creatorId: userId, source: 'KICK' } });
      if (isLive && !current?.isLive) {
        const last = await tx.streamSession.findFirst({ where: { creatorId: userId }, orderBy: { startedAt: 'desc' } });
        const reconnect = !!last?.endedAt && sentAt.getTime() - last.endedAt.getTime() < COOLDOWN_MS;
        if (reconnect) await tx.streamSession.update({ where: { id: last.id }, data: { endedAt: null } });
        else {
          await tx.streamSession.create({ data: { creatorId: userId, title: data.title, gameName: current?.gameName ?? null, startedAt: sentAt } });
          await tell(await followers('nLive'), { title: `🔴 ${username} فتح بث`, body: data.title, url });
        }
      } else if (!isLive) {
        await tx.streamSession.updateMany({ where: { creatorId: userId, endedAt: null }, data: { endedAt: sentAt } });
      }
    } else if (type === 'livestream.metadata.updated') {
      const current = await tx.stream.findFirst({ where: { creatorId: userId, source: 'KICK' } });
      const title = String(event.metadata?.title || '').slice(0, 160);
      const game = String(event.metadata?.category?.name || '').slice(0, 80);
      const categoryChanged = !!game && game !== current?.gameName;
      const titleChanged = !!title && !!current && title !== current.title;
      const quiet = !!current?.categoryNotifiedAt && sentAt.getTime() - current.categoryNotifiedAt.getTime() < COOLDOWN_MS;
      const announce = !!current?.isLive && categoryChanged && !quiet;
      const data = { ...(title && { title }), ...(game && { gameName: game }), ...(announce && { categoryNotifiedAt: sentAt }) };
      if (current) await tx.stream.update({ where: { id: current.id }, data });
      else await tx.stream.create({ data: { title: title || 'Kick stream', gameName: game || null, platform: 'Kick', streamUrl, creatorId: userId, source: 'KICK' } });
      if (game) await tx.streamSession.updateMany({ where: { creatorId: userId, endedAt: null }, data: { gameName: game } });
      if (announce) await tell(await followers('nCategory', game), { title: `🎮 ${username} صار يلعب ${game}`, body: title || current.title, url });
      else if (current?.isLive && titleChanged && !categoryChanged) await tell(await followers('nTitle'), { title: `✏️ ${username} غيّر عنوان البث`, body: title, url });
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
    return outbox;
  }
}
