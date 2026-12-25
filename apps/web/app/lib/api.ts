export const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
export const TOKEN_KEY = 'nexora_access_token';

const cache = new Map<string, any>();
const pending = new Map<string, Promise<any>>();

/** Last successful GET for this path, used to paint a section instantly while it refreshes. */
export const peek = (path: string, token: string) => cache.get(`${token} ${path}`);

export async function request(path: string, token: string, options: RequestInit = {}): Promise<any> {
  const method = (options.method || 'GET').toUpperCase();
  const key = `${token} ${path}`;
  if (method === 'GET' && pending.has(key)) return pending.get(key); // share identical in-flight requests

  const run = (async () => {
    const headers = new Headers(options.headers || {});
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    const response = await fetch(`${API}${path}`, { ...options, headers });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(Array.isArray(data.message) ? data.message.join(', ') : (data.message || `Request failed (${response.status})`));
      (error as any).status = response.status;
      throw error;
    }
    if (method === 'GET') cache.set(key, data); else cache.clear();
    return data;
  })();

  if (method !== 'GET') return run;
  pending.set(key, run);
  try { return await run; } finally { pending.delete(key); }
}

export const send = (path: string, token: string, method = 'POST', body?: unknown) =>
  request(path, token, { method, body: body === undefined ? undefined : JSON.stringify(body) });
