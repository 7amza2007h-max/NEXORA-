// Owner content control and the streamer studio. THROWAWAY database only.
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('child_process');

const DB = process.env.E2E_DATABASE_URL;
const BASE = 'http://localhost:4613/api';

test('owner control and studio', { skip: !DB && 'set E2E_DATABASE_URL' }, async t => {
  const env = { ...process.env, PORT: '4613', DATABASE_URL: DB, DIRECT_URL: DB, JWT_SECRET: 'x'.repeat(40) };
  let server;
  const start = async () => {
    server = spawn(process.execPath, ['dist/main'], { env, stdio: 'ignore' });
    for (let i = 0; ; i++) {
      try { await fetch(`${BASE}/health`); return; } catch {
        if (i > 100) throw new Error('API did not start');
        await new Promise(r => setTimeout(r, 100));
      }
    }
  };
  await start();
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasourceUrl: DB });
  t.after(async () => { server.kill(); await db.$disconnect(); });
  let ip = 0;
  const call = async (method, url, token, body) => {
    const r = await fetch(BASE + url, { method, headers: { 'X-Forwarded-For': `10.2.0.${ip++}`, 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
    return { status: r.status, data: await r.json() };
  };
  const run = `o${Date.now().toString(36)}`;
  const register = async n => (await call('POST', '/auth/register', null, { username: `${n}_${run}`, email: `${n}_${run}@example.com`, password: 'password123' })).data;
  const boss = await register('boss'), admin = await register('adm'), star = await register('star');
  await db.user.update({ where: { id: boss.user.id }, data: { role: 'OWNER' } });
  await db.user.update({ where: { id: admin.user.id }, data: { role: 'ADMIN' } });
  await db.user.update({ where: { id: star.user.id }, data: { role: 'CREATOR' } });
  await db.creatorProfile.create({ data: { userId: star.user.id, displayName: 'Star', status: 'ACTIVE' } });
  const O = boss.accessToken, S = star.accessToken;

  for (const type of ['tournaments', 'shorts', 'squad', 'communities', 'posts', 'items', 'announcements', 'notifications', 'games', 'streams', 'users']) {
    assert.equal((await call('GET', `/owner/content/${type}`, O)).status, 200, type);
  }
  assert.equal((await call('GET', '/owner/content/users', admin.accessToken)).status, 403);

  await db.notification.createMany({ data: [boss, admin].map(u => ({ userId: u.user.id, title: `T${run}`, body: 'b' })) });
  const [note] = (await call('GET', `/owner/content/notifications?q=T${run}`, O)).data;
  assert.equal((await call('DELETE', `/owner/content/notifications/${note.id}`, admin.accessToken)).status, 403);
  assert.equal((await call('DELETE', `/owner/content/notifications/${note.id}`, O)).status, 200);
  assert.equal(await db.notification.count({ where: { title: `T${run}` } }), 0);

  const jpeg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]).toString('base64');
  const A = admin.accessToken;
  assert.equal((await call('PATCH', '/me/account', A, { username: `new_${run}`, avatar: jpeg })).status, 200);
  assert.equal((await call('GET', `/players/new_${run}`)).data.profile.avatarUrl, jpeg);
  assert.equal((await call('PATCH', '/me/account', A, { username: `BOSS_${run}` })).status, 400, 'taken, ignoring case');
  assert.equal((await call('PATCH', '/me/account', A, { username: 'bad name' })).status, 400);
  assert.equal((await call('PATCH', '/me/account', A, { avatar: 'data:image/svg+xml;base64,PHN2Zz4=' })).status, 400);
  assert.equal((await call('PATCH', '/me/account', A, { avatar: 'data:image/jpeg;base64,PHNjcmlwdD4=' })).status, 400);
  assert.equal((await call('PATCH', '/creator/studio', S, { displayName: 'New Star', bio: 'hi' })).status, 200);
  assert.equal((await call('GET', '/creator/studio', S)).data.profile.displayName, 'New Star');
  const item = await call('POST', '/feature-items/STREAM_SCHEDULE', S, { title: 'Tonight', startsAt: new Date(Date.now() + 3_600_000).toISOString() });
  assert.equal((await call('DELETE', `/creator/studio/schedule/${item.data.id}`, S)).status, 200);
  assert.equal((await call('GET', '/creator/studio', O)).status, 403);

  // A removed game must not come back on the next start.
  const game = await db.game.findFirst({ where: { name: 'Ludo King' } });
  if (game) {
    assert.equal((await call('DELETE', `/owner/content/games/${game.id}`, O)).status, 200);
    server.kill(); await new Promise(r => server.once('exit', r)); await start();
    assert.equal(await db.game.count({ where: { name: 'Ludo King' } }), 0);
  }

  assert.equal((await call('DELETE', `/owner/content/users/${boss.user.id}`, O)).status, 403);
  assert.equal((await call('DELETE', `/owner/content/users/${star.user.id}`, O)).status, 200);
  assert.equal((await call('GET', '/me', S)).status, 401);
  assert.equal((await call('GET', `/streamers/${star.user.username}`)).status, 404);
});
