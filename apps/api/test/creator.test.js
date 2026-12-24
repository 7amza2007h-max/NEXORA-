// Run after build: npm run build && npm test
const test = require('node:test'), assert = require('node:assert');
const { CreatorApplicationController: C } = require('../dist/creator-application.controller');
const user = { user: { sub: 'u1', role: 'USER' } };
test('user cannot list or approve applications', async () => {
  const c = new C({});
  assert.throws(() => c.list(user), { status: 403 });
  await assert.rejects(c.decide(user, 'a', { status: 'APPROVED' }), { status: 403 });
});
test('rejection needs a reason', async () => {
  await assert.rejects(new C({}).decide({ user: { sub: 'x', role: 'ADMIN' } }, 'a', { status: 'REJECTED' }), { status: 400 });
});
