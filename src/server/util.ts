import crypto from 'crypto';

export function log(...args: unknown[]): void {
  console.log('[pantok]', ...args);
}

export function hashSeed(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function fisherYates<T>(items: T[], seed: string): T[] {
  const array = items.slice();
  const random = mulberry32(hashSeed(seed));
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [array[i], array[j]] = [array[j] as T, array[i] as T];
  }
  return array;
}

export function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(String(value), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function md5(value: string): string {
  return crypto.createHash('md5').update(value).digest('hex');
}

export function safeFileName(key: string): string {
  return `${key.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`;
}

export function humanSize(bytes: number | null | undefined): string | null {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return null;
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = n;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index++;
  }
  return `${value.toFixed(value >= 10 || index === 0 ? 0 : 1)} ${units[index]}`;
}

export function decodeEntities(value: string): string {
  return String(value || '')
    .replace(/&amp;/g, '&')
    .replace(/&#x2F;/g, '/')
    .replace(/&#47;/g, '/')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

export function slugify(value: string): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]/g, '');
}

export function parseCount(text: string | null | undefined): number | null {
  const raw = String(text || '').trim().toUpperCase();
  if (!raw) return null;
  const match = raw.match(/^([\d.,]+)\s*([KMB])?$/);
  if (!match) return null;
  const base = Number((match[1] || '').replace(/,/g, ''));
  if (!Number.isFinite(base)) return null;
  const unit = ({ K: 1e3, M: 1e6, B: 1e9 } as Record<string, number>)[match[2] || ''] || 1;
  return Math.round(base * unit);
}

export function num(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runPool<T, R>(
  tasks: T[],
  concurrency: number,
  handler: (task: T) => Promise<R>
): Promise<Array<{ ok: true; task: T; value: R } | { ok: false; task: T; error: Error }>> {
  let index = 0;
  const results: Array<{ ok: true; task: T; value: R } | { ok: false; task: T; error: Error }> = [];
  async function worker(): Promise<void> {
    while (index < tasks.length) {
      const task = tasks[index++] as T;
      try {
        results.push({ ok: true, task, value: await handler(task) });
      } catch (error) {
        results.push({ ok: false, task, error: error instanceof Error ? error : new Error(String(error)) });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  return results;
}

export function uniquePush(list: string[], value: string | null | undefined, cap: number): void {
  if (!value) return;
  if (list.includes(value)) return;
  list.push(value);
  if (list.length > cap) list.splice(0, list.length - cap);
}
