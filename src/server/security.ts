import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { SECRET } from './config';

interface TokenPayload {
  v: number;
  sid: string;
  iat: number;
  exp: number;
  ua: string;
  ip: string;
}

function digest(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 16);
}

function sign(body: string): string {
  return crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
}

export function issueSessionToken(req: Request): { token: string; payload: TokenPayload } {
  const now = Date.now();
  const payload: TokenPayload = {
    v: 1,
    sid: crypto.randomBytes(12).toString('hex'),
    iat: now,
    exp: now + 2 * 3600 * 1000,
    ua: digest(String(req.headers['user-agent'] || '')),
    ip: digest(String(req.ip || '')),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return { token: `${body}.${sign(body)}`, payload };
}

export function verifySessionToken(token: unknown, req: Request): TokenPayload | null {
  if (!token || typeof token !== 'string' || token.length > 512) return null;
  const [body, signature] = token.split('.');
  if (!body || !signature) return null;
  const expected = sign(body);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let payload: TokenPayload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
  } catch {
    return null;
  }
  if (!payload || payload.v !== 1 || !payload.exp || payload.exp < Date.now()) return null;
  if (payload.ua !== digest(String(req.headers['user-agent'] || ''))) return null;
  if (process.env.STRICT_IP_CHECK === 'true' && payload.ip !== digest(String(req.ip || ''))) return null;
  return payload;
}

interface Bucket {
  count: number;
  reset: number;
}

const buckets = new Map<string, Bucket>();
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) if (now > bucket.reset) buckets.delete(key);
}, 60000).unref();

function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || now > bucket.reset) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  bucket.count++;
  return bucket.count <= max;
}

export function handshakeLimiter(req: Request, res: Response, next: NextFunction): void {
  if (!rateLimit(`hs:${req.ip}`, 60, 60000)) {
    res.status(429).json({ error: 'rate_limited' });
    return;
  }
  next();
}

export function sessionGuard(req: Request, res: Response, next: NextFunction): void {
  if (req.path === '/api/health' || req.path === '/api/handshake') return next();
  if (!req.path.startsWith('/api/')) return next();
  const token = req.headers['x-session'] || req.headers['x-pantok-session'];
  const payload = verifySessionToken(token, req);
  if (!payload) {
    res.status(401).json({ error: 'invalid_session', message: 'Sesi tidak valid. Muat ulang halaman.' });
    return;
  }
  (req as Request & { pantokSession?: TokenPayload }).pantokSession = payload;
  res.setHeader('x-session-ttl', String(Math.max(0, Math.floor((payload.exp - Date.now()) / 1000))));
  const key = `${payload.sid}:${req.ip}`;
  const heavy = /\/(fyp|archive|search|comments|download|stickers|profile)/.test(req.path) && req.method === 'GET';
  const ok = heavy ? rateLimit(`h:${key}`, 60, 60000) : rateLimit(`r:${key}`, 240, 60000);
  if (!ok) {
    res.status(429).json({ error: 'rate_limited', message: 'Terlalu banyak permintaan. Coba lagi sebentar.' });
    return;
  }
  next();
}
