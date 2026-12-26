const API_ORIGIN = 'https://nexora-black-two.vercel.app';

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const target = new URL(url.pathname + url.search, env.API_ORIGIN || API_ORIGIN);
  return fetch(new Request(target, request), { redirect: 'manual' });
}
