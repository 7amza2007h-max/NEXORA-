// End-to-end over HTTP against a real PostgreSQL. Use a THROWAWAY database (never production):
//   npx prisma db push && npm run build && E2E_DATABASE_URL=postgresql://... npm run test:e2e
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('child_process');
const { generateKeyPairSync, createSign, randomUUID } = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DB = process.env.E2E_DATABASE_URL;
const PORT = 4610;
const BASE = `http://localhost:${PORT}/api`;

test('API end to end', { skip: !DB && 'set E2E_DATABASE_URL' }, async t => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const mailFile = path.join(os.tmpdir(), `nexora-mail-${randomUUID()}`);
  const kickSubscriptionFile = path.join(os.tmpdir(), `nexora-kick-subscriptions-${randomUUID()}`);
  fs.writeFileSync(mailFile, '');
  fs.writeFileSync(kickSubscriptionFile, '');
  const server = spawn(process.execPath, ['-r', './test/mock-external.js', 'dist/main'], {
    env: {
      ...process.env, PORT: String(PORT), DATABASE_URL: DB, DIRECT_URL: DB, JWT_SECRET: 'x'.repeat(40),
      WEB_ORIGIN: 'http://web.test', KICK_CLIENT_ID: 'id', KICK_CLIENT_SECRET: 'secret',
      KICK_REDIRECT_URI: `${BASE}/auth/kick/callback`, RESEND_API_KEY: 'k', MAIL_FROM: 'a@b.test',
      MOCK_MAIL_FILE: mailFile, MOCK_KICK_SUBSCRIPTION_FILE: kickSubscriptionFile,
      KICK_WEBHOOK_PUBLIC_KEY: publicKey.export({ type: 'spki', format: 'pem' })
    },
    stdio: ['ignore', 'ignore', 'pipe']
  });
  let log = '';
  server.stderr.on('data', d => { log += d; });
  t.after(() => {
    server.kill();
    try { fs.unlinkSync(mailFile); } catch {}
    try { fs.unlinkSync(kickSubscriptionFile); } catch {}
    if (process.env.E2E_LOG) console.error(log);
  });
  for (let i = 0; ; i++) {
    try { await fetch(`${BASE}/health`); break; } catch {
      if (i > 100) throw new Error(`API did not start:\n${log}`);
      await new Promise(r => setTimeout(r, 100));
    }
  }

  let ip = 0; // each call gets its own client address so the rate limit does not interfere
  async function call(method, url, { token, body, headers = {}, raw } = {}) {
    const r = await fetch(BASE + url, {
      method, redirect: 'manual',
      headers: {
        'X-Forwarded-For': `10.0.${ip >> 8}.${ip++ & 255}`, ...(token && { Authorization: `Bearer ${token}` }),
        ...((body || raw) && { 'Content-Type': 'application/json' }), ...headers
      },
      body: raw ?? (body && JSON.stringify(body))
    });
    const text = await r.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, data, headers: r.headers };
  }
  const run = randomUUID().slice(0, 6);
  const register = async name => (await call('POST', '/auth/register', {
    body: { username: `${name}_${run}`, email: `${name}_${run}@example.com`, password: 'password123' }
  })).data;
  const mailToken = (to, kind) => {
    const mails = fs.readFileSync(mailFile, 'utf8').trim().split('\n').map(JSON.parse);
    return mails.reverse().find(m => m.to[0] === to && m.text.includes(kind)).text.match(new RegExp(`${kind}=([\\w-]+)`))[1];
  };

  const alice = await register('alice'), bob = await register('bob');

  await t.test('sections are listed', async () => {
    const r = await call('GET', '/modules');
    assert.equal(r.status, 200);
    assert.ok(r.data.length >= 23);
  });

  await t.test('email verification is single use', async () => {
    const token = mailToken(alice.user.email, 'verify_token');
    assert.equal((await call('POST', '/auth/verify-email', { body: { token } })).status, 201);
    assert.equal((await call('POST', '/auth/verify-email', { body: { token } })).status, 401);
  });

  await t.test('password reset revokes old sessions', async () => {
    const email = bob.user.email;
    assert.equal((await call('POST', '/auth/password/forgot', { body: { email: 'nobody@example.com' } })).status, 201);
    await call('POST', '/auth/password/forgot', { body: { email } });
    const r = await call('POST', '/auth/password/reset', { body: { token: mailToken(email, 'reset_token'), password: 'newpassword1' } });
    assert.equal(r.status, 201);
    assert.equal((await call('GET', '/me', { token: bob.accessToken })).status, 401);
    assert.equal((await call('GET', '/me', { token: r.data.accessToken })).status, 200);
    assert.equal((await call('POST', '/auth/login', { body: { email, password: 'password123' } })).status, 401);
    bob.accessToken = r.data.accessToken;
  });

  const startState = async (url, token) => {
    const r = token ? await call('POST', url, { token }) : await call('GET', url);
    const target = token ? r.data.url : r.headers.get('location');
    return { state: new URL(target).searchParams.get('state'), cookie: r.headers.get('set-cookie')?.split(';')[0] };
  };
  const kickId = String(Date.now() % 1_000_000_000);

  await t.test('Kick link needs confirmation from the account that asked for it', async () => {
    const { state } = await startState('/auth/kick/link/start', alice.accessToken);
    const back = await call('GET', `/auth/kick/callback?code=${kickId}&state=${state}`);
    const link = new URL(back.headers.get('location')).hash.replace('#kick_link=', '');
    assert.ok(link);
    assert.equal((await call('GET', '/me', { token: link })).status, 401, 'link ticket is not a session');
    assert.equal((await call('POST', '/auth/kick/link/confirm', { token: bob.accessToken, body: { token: link } })).status, 401);
    const ok = await call('POST', '/auth/kick/link/confirm', { token: alice.accessToken, body: { token: link } });
    assert.deepEqual(ok.data, { linked: true, eventsSubscribed: true });
  });

  await t.test('Kick sign-in is bound to the browser that started it and does not wait for event subscriptions', async () => {
    const subscriptionsBeforeLogin = fs.readFileSync(kickSubscriptionFile, 'utf8');
    const a = await startState('/auth/kick/login');
    const stolen = await call('GET', `/auth/kick/callback?code=5&state=${a.state}`);
    assert.match(stolen.headers.get('location'), /oauth_error/);
    const b = await startState('/auth/kick/login');
    const fine = await call('GET', `/auth/kick/callback?code=${kickId}&state=${b.state}`, { headers: { Cookie: b.cookie } });
    const ticket = new URL(fine.headers.get('location')).hash.match(/session_ticket=([^&]+)/)[1];
    const session = await call('POST', '/auth/session/exchange', { body: { ticket } });
    assert.equal(session.data.user.id, alice.user.id);
    assert.equal(fs.readFileSync(kickSubscriptionFile, 'utf8'), subscriptionsBeforeLogin, 'login callback must not wait for Kick event subscription requests');
    assert.equal((await call('POST', '/auth/session/exchange', { body: { ticket } })).status, 401);
  });

  await t.test('Kick sign-in does not take over an existing account by email', async () => {
    const id = String(Number(kickId) + 1);
    await call('POST', '/auth/register', { body: { username: `squat_${run}`, email: `kick${id}@example.com`, password: 'password123' } });
    const s = await startState('/auth/kick/login');
    const r = await call('GET', `/auth/kick/callback?code=${id}&state=${s.state}`, { headers: { Cookie: s.cookie } });
    assert.match(decodeURIComponent(r.headers.get('location')), /already exists/);
  });

  const event = (type, payload, { id = randomUUID(), at = new Date(), tamper = false } = {}) => {
    const raw = JSON.stringify(payload);
    const signature = createSign('RSA-SHA256').update(`${id}.${at.toISOString()}.${raw}`).sign(privateKey, 'base64');
    return call('POST', '/webhooks/kick', {
      raw: tamper ? raw.replace('true', 'false') : raw,
      headers: {
        'Kick-Event-Message-Id': id, 'Kick-Event-Message-Timestamp': at.toISOString(),
        'Kick-Event-Signature': signature, 'Kick-Event-Type': type
      }
    });
  };
  const broadcaster = { user_id: Number(kickId), username: 'alice', channel_slug: 'alice' };

  await t.test('webhooks: signature, replay, age and duplicates', async () => {
    const live = { broadcaster, is_live: true, title: 'Ranked night' };
    assert.equal((await event('livestream.status.updated', live, { tamper: true })).status, 401);
    assert.equal((await event('livestream.status.updated', live, { at: new Date(Date.now() - 2 * 3600e3) })).status, 401);
    await call('POST', `/follows/${alice.user.id}`, { token: bob.accessToken });
    const id = randomUUID();
    assert.deepEqual((await event('livestream.status.updated', live, { id })).data, { received: true });
    assert.deepEqual((await event('livestream.status.updated', live, { id })).data, { duplicate: true });
    const notes = (await call('GET', '/notifications', { token: bob.accessToken })).data;
    assert.equal(notes.filter(n => n.title === 'Streamer is live').length, 1);
    assert.equal((await event('channel.followed', { broadcaster, follower: { username: 'fan' } })).status, 200);
  });

  await t.test('approval, live list, and going offline', async () => {
    const apply = await call('POST', '/creator-applications', { token: alice.accessToken, body: {
      channelName: 'alice', channelUrl: 'https://kick.com/alice', platform: 'KICK', description: 'Ranked streams every weekend.'
    } });
    assert.equal(apply.status, 201);
    const { PrismaClient } = require('@prisma/client');
    const db = new PrismaClient({ datasourceUrl: DB });
    await db.user.update({ where: { id: bob.user.id }, data: { role: 'OWNER' } });
    await db.$disconnect();
    assert.equal((await call('PATCH', `/creator-applications/${apply.data.id}`, { token: bob.accessToken, body: { status: 'APPROVED' } })).status, 200);
    let live = (await call('GET', '/live-now')).data;
    assert.ok(live.some(u => u.id === alice.user.id));
    assert.ok(!('email' in live[0]));
    await event('livestream.status.updated', { broadcaster, is_live: false, title: 'Ranked night' });
    live = (await call('GET', '/live-now')).data;
    assert.ok(!live.some(u => u.id === alice.user.id));
  });

  await t.test('unsafe links and bad input are rejected', async () => {
    const owner = bob.accessToken;
    const r = await call('POST', '/feature-items/MARKET_LISTING', { token: owner, body: { title: 'x', url: 'javascript:alert(1)' } });
    assert.equal(r.status, 400);
    assert.equal((await call('POST', '/zom-shorts', { token: owner, body: { title: 'x', mediaUrl: 'javascript:alert(1)' } })).status, 400);
    assert.equal((await call('POST', '/squad-posts', { token: owner, body: { title: 'x', gameId: 'missing' } })).status, 400);
    assert.equal((await call('POST', '/communities/missing/join', { token: owner })).status, 400);
  });

  await t.test('tournament bracket from registration to champion', async () => {
    const { PrismaClient } = require('@prisma/client');
    const db = new PrismaClient({ datasourceUrl: DB });
    const game = await db.game.create({ data: { name: `G ${run}`, slug: `g-${run}` } });
    await db.$disconnect();
    const owner = bob.accessToken;
    const cup = (await call('POST', '/tournaments', { token: owner, body: { title: 'Cup', gameId: game.id, maxTeams: 3 } })).data;
    for (const [i, name] of ['one', 'two', 'three'].entries()) {
      const player = await register(`p${i}`);
      assert.equal((await call('POST', `/tournaments/${cup.id}/teams`, { token: player.accessToken, body: { name } })).status, 201);
      if (i === 0) assert.equal((await call('POST', `/tournaments/${cup.id}/teams`, { token: player.accessToken, body: { name: 'again' } })).status, 409);
    }
    assert.equal((await call('POST', `/tournaments/${cup.id}/teams`, { token: owner, body: { name: 'four' } })).status, 409);
    assert.equal((await call('POST', `/tournaments/${cup.id}/bracket`, { token: alice.accessToken })).status, 403);
    let view = (await call('POST', `/tournaments/${cup.id}/bracket`, { token: owner })).data;
    assert.equal(view.matches.length, 3);
    for (const round of [1, 2]) {
      const match = view.matches.find(m => m.round === round && m.status === 'SCHEDULED');
      assert.equal((await call('PATCH', `/tournaments/${cup.id}/matches/${match.id}`, { token: owner, body: { scoreA: 1, scoreB: 1 } })).status, 400);
      view = (await call('PATCH', `/tournaments/${cup.id}/matches/${match.id}`, { token: owner, body: { scoreA: 2, scoreB: 0 } })).data;
    }
    assert.equal(view.status, 'COMPLETED');
    assert.equal((await call('GET', `/tournaments/${cup.id}`)).status, 200);
  });

  await t.test('login is rate limited per client', async () => {
    let last;
    for (let i = 0; i < 11; i++) {
      last = await call('POST', '/auth/login', { body: { email: 'z@example.com', password: 'password123' }, headers: { 'X-Forwarded-For': '10.9.9.9' } });
    }
    assert.equal(last.status, 429);
  });
});
