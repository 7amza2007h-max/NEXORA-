const API_ORIGIN = 'https://nexora-black-two.vercel.app';

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const target = new URL(url.pathname + url.search, env.API_ORIGIN || API_ORIGIN);
  const forwarded = new Request(target, request);
  // Lets the API rate-limit each visitor separately. Never pass through what the browser sent.
  forwarded.headers.delete('x-nexora-client-ip');
  forwarded.headers.delete('x-nexora-proxy-secret');
  if (env.PROXY_SECRET) {
    forwarded.headers.set('x-nexora-proxy-secret', env.PROXY_SECRET);
    forwarded.headers.set('x-nexora-client-ip', request.headers.get('cf-connecting-ip') || '');
  }
  return fetch(forwarded, { redirect: 'manual' });
}
