const configuredApi = (process.env.NEXT_PUBLIC_API_URL || '').trim().replace(/\/+$/, '');
// Never send production visitors to their own device's localhost when the env var is missing.
export const API = configuredApi || (process.env.NODE_ENV === 'development'
  ? 'http://localhost:4000/api'
  : 'https://nexora-black-two.vercel.app/api');
export const TOKEN_KEY = 'nexora_access_token';

const REQUEST_TIMEOUT_MS = 20_000;
const cache = new Map<string, any>();
const pending = new Map<string, Promise<any>>();

/** Last successful GET for this path, used to paint a section instantly while it refreshes. */
export const peek = (path: string, token: string) => cache.get(`${token} ${path}`);

function requestError(error: unknown, timedOut: boolean): Error {
  if (timedOut || (error instanceof Error && error.name === 'AbortError')) {
    return new Error('The NEXORA server is taking too long to respond. Please try again.');
  }
  if (error instanceof TypeError) {
    return new Error('Could not connect to NEXORA. Check your connection and try again.');
  }
  return error instanceof Error ? error : new Error('Something went wrong. Please try again.');
}

export async function request(path: string, token: string, options: RequestInit = {}): Promise<any> {
  const method = (options.method || 'GET').toUpperCase();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const key = `${token} ${normalizedPath}`;
  if (method === 'GET' && pending.has(key)) return pending.get(key);

  const run = (async () => {
    const headers = new Headers(options.headers || {});
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const externalSignal = options.signal;
    const abortFromCaller = () => controller.abort(externalSignal?.reason);
    externalSignal?.addEventListener('abort', abortFromCaller, { once: true });

    try {
      const response = await fetch(`${API}${normalizedPath}`, {
        ...options,
        headers,
        signal: controller.signal,
        cache: method === 'GET' ? 'no-store' : options.cache
      });
      const text = await response.text();
      let data: any = {};
      try { data = text ? JSON.parse(text) : {}; } catch { data = { message: text || 'Unexpected server response' }; }
      if (!response.ok) {
        const error = new Error(Array.isArray(data.message) ? data.message.join(', ') : (data.message || `Request failed (${response.status})`));
        (error as any).status = response.status;
        throw error;
      }
      if (method === 'GET') cache.set(key, data); else cache.clear();
      return data;
    } catch (error) {
      throw requestError(error, controller.signal.aborted && !externalSignal?.aborted);
    } finally {
      clearTimeout(timeout);
      externalSignal?.removeEventListener('abort', abortFromCaller);
    }
  })();

  if (method !== 'GET') return run;
  pending.set(key, run);
  try { return await run; } finally { pending.delete(key); }
}

export const send = (path: string, token: string, method = 'POST', body?: unknown) =>
  request(path, token, { method, body: body === undefined ? undefined : JSON.stringify(body) });
