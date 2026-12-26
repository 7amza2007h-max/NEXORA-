// Preloaded into the API process by the end-to-end test: stands in for Kick and Resend.
const fs = require('fs');
const real = global.fetch;
const reply = body => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
global.fetch = async (input, init = {}) => {
  const url = String(input);
  if (url.startsWith('https://api.resend.com')) {
    fs.appendFileSync(process.env.MOCK_MAIL_FILE, JSON.stringify(JSON.parse(init.body)) + '\n');
    return reply({ id: 'mail' });
  }
  if (url === 'https://id.kick.com/oauth/token') return reply({ access_token: String(new URLSearchParams(init.body).get('code') || 'app') });
  if (url === 'https://api.kick.com/public/v1/users') {
    const id = init.headers.Authorization.split(' ')[1]; // the test uses the OAuth code as the Kick user id
    return reply({ data: [{ user_id: Number(id), name: `kick${id}`, email: `kick${id}@example.com` }] });
  }
  if (url.startsWith('https://api.kick.com/public/v1/events/subscriptions')) {
    if (init.method === 'POST' && process.env.MOCK_KICK_SUBSCRIPTION_FILE) {
      fs.appendFileSync(process.env.MOCK_KICK_SUBSCRIPTION_FILE, 'subscribed\n');
    }
    return reply({ data: [] });
  }
  return real(input, init);
};
