import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { CACHE_DIR, SESSION_DIR } from './config';
import { safeFileName } from './util';
import type { CacheEntry, Session } from './types';

export function readJsonFile<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

export function writeJsonFile(file: string, data: unknown, strict = false): void {
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(data), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (error) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* ignore */
    }
    if (strict) throw error;
  }
}

export function readCacheEntry<T = unknown>(key: string): CacheEntry<T> | null {
  const entry = readJsonFile<CacheEntry<T> | null>(path.join(CACHE_DIR, safeFileName(key)), null);
  if (!entry || typeof entry.cached_at !== 'number' || !('data' in entry)) return null;
  return entry;
}

export function isCacheExpired(entry: CacheEntry | null): boolean {
  if (!entry) return true;
  return Date.now() - entry.cached_at > (Number(entry.ttl_minutes) || 0) * 60000;
}

export function readCache<T = unknown>(key: string, options: { allowStale?: boolean } = {}): T | null {
  const entry = readCacheEntry<T>(key);
  if (!entry) return null;
  if (isCacheExpired(entry) && !options.allowStale) return null;
  return entry.data;
}

export function writeCache(key: string, data: unknown, ttlMinutes: number): void {
  writeJsonFile(path.join(CACHE_DIR, safeFileName(key)), {
    cached_at: Date.now(),
    ttl_minutes: ttlMinutes,
    data,
  } satisfies CacheEntry);
}

export function readSessionFile(sessionId: string): Session | null {
  if (!/^[a-f0-9-]{36}$/i.test(sessionId)) return null;
  const session = readJsonFile<Session | null>(path.join(SESSION_DIR, `${sessionId}.json`), null);
  if (!session || session.session_id !== sessionId || !Array.isArray(session.categories) || !session.categories.every((id) => typeof id === 'string') || typeof session.created_at !== 'string') return null;
  session.saved_ids = Array.isArray(session.saved_ids) ? session.saved_ids.filter((id) => typeof id === 'string').slice(-1000) : [];
  session.saved_items = Array.isArray(session.saved_items) ? session.saved_items.filter((item) => item && typeof item.video_id === 'string' && session.saved_ids!.includes(item.video_id)) : [];
  session.events = Array.isArray(session.events) ? session.events : [];
  session.seen_ids = Array.isArray(session.seen_ids) ? session.seen_ids : [];
  return session;
}

export function writeSession(session: Session): void {
  if (!session || !/^[a-f0-9-]{36}$/i.test(session.session_id)) return;
  writeJsonFile(path.join(SESSION_DIR, `${session.session_id}.json`), session, true);
}
