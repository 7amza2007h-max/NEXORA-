// Run after build: npm run build && npm test
const test = require('node:test');
const assert = require('node:assert');

const { CreatorApplicationController: C } = require('../dist/creator-application.controller');

test('regular users cannot list or approve streamer applications', async () => {
  const controller = new C({});
  const user = { user: { sub: 'u1', role: 'USER' } };
  assert.throws(() => controller.list(user), { status: 403 });
  await assert.rejects(controller.decide(user, 'a', { status: 'APPROVED' }), { status: 403 });
});

test('Admins need the dedicated creator_applications.review permission', async () => {
  const controller = new C({});
  const admin = { user: { sub: 'a1', role: 'ADMIN', adminPermissions: [] } };
  assert.throws(() => controller.list(admin), { status: 403 });
  const permittedAdmin = { user: { sub: 'a1', role: 'ADMIN', adminPermissions: ['creator_applications.review'] } };
  // The reason validation happens before database access.
  await assert.rejects(controller.decide(permittedAdmin, 'missing', { status: 'REJECTED' }), { status: 400 });
});

test('Owner can reach the review queue', async () => {
  const controller = new C({ creatorApplication: { findMany: async () => [] } });
  const owner = { user: { sub: 'owner', role: 'OWNER', adminPermissions: [] } };
  assert.deepEqual(await controller.list(owner), []);
});

test('Streamer application is blocked until Kick is linked', async () => {
  const controller = new C({ connectedAccount: { findUnique: async () => null } });
  const user = { user: { sub: 'u2', role: 'USER' } };
  await assert.rejects(controller.apply(user, {
    channelName: 'channel', channelUrl: 'https://kick.com/channel',
    platform: 'KICK', description: 'I make gaming content and stream weekly.'
  }), { status: 400 });
});
