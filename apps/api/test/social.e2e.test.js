// Follows, alerts, badges and public pages. THROWAWAY database only:
//   npx prisma db push && npm run build && E2E_DATABASE_URL=postgresql://... node --test test/social.e2e.test.js
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('child_process');
const { generateKeyPairSync, createSign, randomUUID } = require('crypto');
const webpush = require('web-push');

const DB = process.env.E2E_DATABASE_URL;
const PORT = 4611;
const BASE = `http://localhost:${PORT}/api`;

test('followers, alerts and badges', { skip: !DB && 'set E2E_DATABASE_URL' }, async t => {
  const kick = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const vapid = webpush.generateVAPIDKeys();
  const server = spawn(process.execPath, ['dist/main'], {
    env: {
      ...process.env, PORT: String(PORT), DATABASE_URL: DB, DIRECT_URL: DB, JWT_SECRET: 'x'.repeat(40), WEB_ORIGIN: 'http://web.test',
      KICK_WEBHOOK_PUBLIC_KEY: kick.publicKey.export({ type: 'spki', format: 'pem' }), VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey
    },
    stdio: ['ignore', 'ignore', 'pipe']
  });
  let log = '';
  server.stderr.on('data', d => { log += d; });
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasourceUrl: DB });
  t.after(async () => { server.kill(); await db.$disconnect(); if (process.env.E2E_LOG) console.error(log); });
  for (let i = 0; ; i++) {
    try { await fetch(`${BASE}/health`); break; } catch {
      if (i > 100) throw new Error(`API did not start:\n${log}`);
      await new Promise(r => setTimeout(r, 100));
    }
  }
  let ip = 0;
  async function call(method, url, token, body, headers = {}) {
    const r = await fetch(BASE + url, {
      method, headers: { 'X-Forwarded-For': `10.1.0.${ip++ & 255}`, 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...headers },
      body: typeof body === 'string' ? body : body && JSON.stringify(body)
    });
    const text = await r.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, data };
  }
  const run = randomUUID().slice(0, 6);
  const register = async name => (await call('POST', '/auth/register', null, { username: `${name}_${run}`, email: `${name}_${run}@example.com`, password: 'password123' })).data;
  const streamer = await register('streamer'), fan = await register('fan'), owner = await register('owner');
  const sid = streamer.user.id, name = streamer.user.username;
  await db.user.update({ where: { id: sid }, data: { role: 'CREATOR' } });
  await db.creatorProfile.create({ data: { userId: sid, displayName: 'The Streamer', status: 'ACTIVE' } });
  await db.connectedAccount.create({ data: { userId: sid, provider: 'KICK', externalId: `k${run}`, displayName: 'The_Streamer' } });
  await db.user.update({ where: { id: owner.user.id }, data: { role: 'OWNER' } });

  const alerts = async () => (await call('GET', '/notifications', fan.accessToken)).data.map(n => n.title);
  async function kickEvent(type, payload) {
    const id = randomUUID(), at = new Date().toISOString(), raw = JSON.stringify({ broadcaster: { user_id: `k${run}`, channel_slug: 'the-streamer' }, ...payload });
    const signature = createSign('RSA-SHA256').update(`${id}.${at}.${raw}`).sign(kick.privateKey, 'base64');
    const r = await call('POST', '/webhooks/kick', null, raw, {
      'Kick-Event-Message-Id': id, 'Kick-Event-Message-Timestamp': at, 'Kick-Event-Signature': signature, 'Kick-Event-Type': type
    });
    assert.equal(r.status, 200);
  }

  await t.test('follow and notification switches', async () => {
    assert.equal((await call('PATCH', `/follows/${sid}`, fan.accessToken, { nLive: false })).status, 404);
    await call('POST', `/follows/${sid}`, fan.accessToken);
    const state = (await call('GET', `/follows/${sid}`, fan.accessToken)).data;
    assert.equal(state.following, true); assert.equal(state.nLive, true); assert.equal(state.nTitle, false);
  });

  await t.test('live, category and reconnect', async () => {
    await kickEvent('livestream.status.updated', { is_live: true, title: 'Ranked night' });
    await kickEvent('livestream.metadata.updated', { metadata: { title: 'Ranked night', category: { name: 'Valorant' } } });
    let got = await alerts();
    assert.ok(got.includes(`🔴 ${name} فتح بث`)); assert.ok(got.includes(`🎮 ${name} صار يلعب Valorant`));
    await kickEvent('livestream.status.updated', { is_live: false, title: 'Ranked night' });
    await kickEvent('livestream.status.updated', { is_live: true, title: 'Back' });
    got = await alerts();
    assert.equal(got.filter(x => x.includes('فتح بث')).length, 1, 'a quick reconnect is not announced twice');
  });

  await t.test('game filter and switches silence alerts', async () => {
    await db.stream.updateMany({ where: { creatorId: sid }, data: { categoryNotifiedAt: null } });
    await call('PATCH', `/follows/${sid}`, fan.accessToken, { games: ['Fortnite'], nAnnouncements: false });
    await kickEvent('livestream.metadata.updated', { metadata: { title: 'Back', category: { name: 'Apex Legends' } } });
    await call('POST', '/announcements', streamer.accessToken, { body: 'Hello followers' });
    const got = await alerts();
    assert.ok(!got.some(x => x.includes('Apex'))); assert.ok(!got.some(x => x.startsWith('📣')));
    assert.equal((await call('POST', '/announcements', fan.accessToken, { body: 'nope' })).status, 403);
  });

  await t.test('badges are staff only and show on the public card', async () => {
    assert.equal((await call('POST', '/admin/badges', fan.accessToken, { name: 'x' })).status, 403);
    const badge = (await call('POST', '/admin/badges', owner.accessToken, { name: `Champion ${run}`, icon: '🏆', color: '#ffcc00' })).data;
    assert.equal((await call('POST', `/admin/badges/${badge.id}/grant`, owner.accessToken, { username: fan.user.username })).status, 201);
    assert.equal((await call('POST', `/admin/badges/${badge.id}/grant`, owner.accessToken, { username: fan.user.username })).status, 400);
    const card = await call('GET', `/players/${fan.user.username}`);
    assert.equal(card.data.badges[0].badge.icon, '🏆');
    assert.ok(!JSON.stringify(card.data).includes('@example.com'), 'public card must not leak email');
  });

  await t.test('public streamer page', async () => {
    const r = await call('GET', `/streamers/${name}`);
    assert.equal(r.status, 200); assert.equal(r.data.kickSlug, 'the-streamer'); assert.equal(r.data.followers, 1);
    assert.equal(r.data.stats.streams, 1); assert.ok(!JSON.stringify(r.data).includes('@example.com'));
    assert.equal((await call('GET', `/streamers/${fan.user.username}`)).status, 404);
  });

  await t.test('push subscriptions accept only real push services', async () => {
    const keys = { p256dh: 'a', auth: 'b' };
    assert.equal((await call('POST', '/push/subscribe', fan.accessToken, { endpoint: 'https://127.0.0.1/x', keys })).status, 400);
    assert.equal((await call('POST', '/push/subscribe', fan.accessToken, { endpoint: `https://web.push.apple.com/${run}`, keys })).status, 201);
    assert.equal((await call('GET', '/push/key')).data.key, vapid.publicKey);
  });
});
