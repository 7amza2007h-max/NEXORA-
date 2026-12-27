import { Injectable, Logger } from '@nestjs/common';

export const KICK_EVENTS = [
  'livestream.status.updated', 'livestream.metadata.updated', 'channel.followed', 'channel.subscription.new',
  'channel.subscription.renewal', 'channel.subscription.gifts'
];

@Injectable()
export class KickService {
  private log = new Logger('Kick');
  private key: { pem: string; at: number } | null = null;

  /** The signing key can rotate, so it is fetched from Kick and cached. */
  async publicKey(forceRefresh = false): Promise<string> {
    if (process.env.KICK_WEBHOOK_PUBLIC_KEY) return process.env.KICK_WEBHOOK_PUBLIC_KEY.replace(/\\n/g, '\n');
    const age = this.key ? Date.now() - this.key.at : Infinity;
    if (!this.key || age > 3_600_000 || (forceRefresh && age > 60_000)) {
      const r = await fetch('https://api.kick.com/public/v1/public-key');
      if (!r.ok) throw new Error(`Kick public key request failed (${r.status})`);
      const body: any = await r.json();
      const pem = body?.data?.public_key;
      if (!pem) throw new Error('Kick public key response was incomplete');
      this.key = { pem, at: Date.now() };
    }
    return this.key.pem;
  }

  /** Best effort: a failure here must not undo account linking. */
  async subscribe(broadcasterId: string): Promise<boolean> {
    const { KICK_CLIENT_ID: id, KICK_CLIENT_SECRET: secret } = process.env;
    if (!id || !secret) return false;
    try {
      const tokenResponse = await fetch('https://id.kick.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
        signal: AbortSignal.timeout(7_000)
      });
      if (!tokenResponse.ok) throw new Error(`app token ${tokenResponse.status}`);
      const { access_token } = await tokenResponse.json() as any;
      const headers = { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' };
      const url = 'https://api.kick.com/public/v1/events/subscriptions';
      const existing = await fetch(`${url}?broadcaster_user_id=${encodeURIComponent(broadcasterId)}`, {
        headers, signal: AbortSignal.timeout(7_000)
      });
      if (!existing.ok) throw new Error(`list subscriptions ${existing.status}`);
      const existingBody: any = await existing.json();
      const have = new Set((Array.isArray(existingBody?.data) ? existingBody.data : []).map((x: any) => x.event));
      const events = KICK_EVENTS.filter(name => !have.has(name)).map(name => ({ name, version: 1 }));
      if (!events.length) return true;
      const r = await fetch(url, {
        method: 'POST', headers,
        body: JSON.stringify({ broadcaster_user_id: Number(broadcasterId), method: 'webhook', events }),
        signal: AbortSignal.timeout(7_000)
      });
      if (!r.ok) throw new Error(`subscribe ${r.status}`);
      return true;
    } catch (error: any) {
      this.log.warn(`Event subscription failed: ${error.message}`);
      return false;
    }
  }
}
