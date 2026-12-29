let token: string | null = null;
let tokenExp = 0;
let handshakePromise: Promise<void> | null = null;

export class ApiError extends Error {
  constructor(message: string, public status: number, public data: unknown) { super(message); }
}

async function request(path: string, options: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const abort = () => controller.abort(options.signal?.reason);
  if (options.signal?.aborted) abort();
  else options.signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), 30000);
  try {
    return await fetch(path, { ...options, signal: controller.signal, credentials: 'same-origin', cache: 'no-store' });
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
  }
}

async function handshake(force = false): Promise<void> {
  if (!force && token && Date.now() < tokenExp - 30000) return;
  if (handshakePromise) return handshakePromise;
  handshakePromise = (async () => {
    const response = await request('/api/handshake', { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new ApiError('handshake_failed', response.status, null);
    const data = await response.json();
    if (typeof data.token !== 'string' || !Number.isFinite(data.expires_at)) throw new ApiError('invalid_handshake', 502, null);
    token = data.token;
    tokenExp = data.expires_at;
  })().finally(() => { handshakePromise = null; });
  return handshakePromise;
}

export async function api<T>(path: string, options: RequestInit & { retry?: boolean } = {}): Promise<T> {
  if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  await handshake();
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  if (options.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('x-session', token);
  const { retry, ...init } = options;
  const response = await request(path, { ...init, headers });
  if (response.status === 401 && retry !== false) {
    await handshake(true);
    return api<T>(path, { ...options, retry: false });
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(data?.message || data?.error || `HTTP ${response.status}`, response.status, data);
  if (data === null) throw new ApiError('invalid_response', 502, null);
  return data as T;
}

export function sessionToken(): string | null { return token; }
export function streamUrl(url: string): string { return `/api/stream?u=${encodeURIComponent(url)}&t=${encodeURIComponent(token || '')}`; }
export function post<T>(path: string, body: unknown): Promise<T> { return api<T>(path, { method: 'POST', body: JSON.stringify(body) }); }
export async function ensureHandshake(): Promise<void> { return handshake(); }
