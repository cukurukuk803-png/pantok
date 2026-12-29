import { Router } from 'express';
import { fetchComments } from '../tiktok/comments';
import { readCache, readCacheEntry, writeCache } from '../cache';
import { clampInt, log, md5 } from '../util';
import type { CommentsResult } from '../types';

export const commentsRouter = Router();

const MEMO_TTL = 15 * 60 * 1000;
const memo = new Map<string, { at: number; data: CommentsResult }>();
const inflight = new Map<string, Promise<CommentsResult>>();
const queue: string[] = [];
const queued = new Set<string>();
let workerRunning = false;

function videoKey(url: string): string {
  const match = String(url).match(/video\/(\d{6,})/);
  return match ? (match[1] as string) : md5(String(url));
}

function fromMemo(key: string): CommentsResult | null {
  const hit = memo.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > MEMO_TTL) {
    memo.delete(key);
    return null;
  }
  return hit.data;
}

async function loadComments(url: string, options: { replies?: boolean; pages?: number }): Promise<CommentsResult> {
  const key = videoKey(url);
  const memoHit = fromMemo(key);
  if (memoHit) return memoHit;
  const pending = inflight.get(key);
  if (pending) return pending;

  const task = (async () => {
    const cacheKey = `comments_${key}`;
    const disk = readCache<CommentsResult>(cacheKey, { allowStale: true });
    if (disk && Array.isArray(disk.comments) && disk.comments.length) {
      memo.set(key, { at: Date.now(), data: disk });
      return disk;
    }
    const result = await fetchComments(url, {
      replies: Boolean(options.replies),
      pages: clampInt(options.pages, 6, 1, 10),
    });
    if (result) {
      memo.set(key, { at: Date.now(), data: result });
      writeCache(cacheKey, result, 30);
    }
    return result;
  })();

  inflight.set(key, task);
  task.finally(() => inflight.delete(key));
  return task;
}

function drainQueue(): void {
  if (workerRunning) return;
  workerRunning = true;
  const step = async (): Promise<void> => {
    const next = queue.shift();
    if (!next) {
      workerRunning = false;
      return;
    }
    queued.delete(next);
    try {
      if (!fromMemo(videoKey(next))) await loadComments(next, { pages: 1 });
    } catch (error) {
      log(`comments prefetch: ${(error as Error).message}`);
    }
    setTimeout(() => {
      step().catch(() => {
        workerRunning = false;
      });
    }, 400);
  };
  step().catch(() => {
    workerRunning = false;
  });
}

commentsRouter.get('/comments', async (req, res) => {
  const url = String(req.query.url || '').trim();
  if (!url) {
    res.status(400).json({ error: 'missing_url' });
    return;
  }
  if (!/(^|\.)tiktok\.com\//i.test(url) || !/video\/\d{6,}/.test(url)) {
    res.status(400).json({ error: 'invalid_url', message: 'URL komentar harus tautan video TikTok' });
    return;
  }
  const replies = String(req.query.replies) === 'true';
  const pages = req.query.pages != null ? clampInt(req.query.pages, 6, 1, 10) : (replies ? 6 : 5);
  const hit = fromMemo(videoKey(url));
  if (hit) {
    res.setHeader('X-Pantok-Cache', 'hit');
    res.json(hit);
    return;
  }
  try {
    const result = await loadComments(url, { replies, pages });
    res.setHeader('X-Pantok-Cache', 'miss');
    res.json(result);
    if (!replies) drainQueue();
  } catch (error) {
    log(`comments failed: ${(error as Error).message}`);
    res.status(502).json({ status: 'gagal/error', message: 'Gagal memuat komentar' });
  }
});

commentsRouter.post('/comments/prefetch', (req, res) => {
  const body = req.body as { urls?: unknown } | undefined;
  const urls = Array.isArray(body?.urls)
    ? body!.urls.filter((url): url is string => typeof url === 'string' && url.length < 300).slice(0, 8)
    : [];
  let queuedCount = 0;
  let cachedCount = 0;
  for (const url of urls) {
    const key = videoKey(url);
    if (fromMemo(key)) {
      cachedCount++;
      continue;
    }
    if (queued.has(key) || inflight.has(key)) continue;
    queue.push(url);
    queued.add(key);
    queuedCount++;
  }
  if (queue.length > 12) queue.splice(12);
  drainQueue();
  res.json({ queued: queuedCount, cached: cachedCount, pending: queue.length });
});

export async function warmComment(url: string): Promise<boolean> {
  const key = videoKey(url);
  if (fromMemo(key) || readCacheEntry(`comments_${key}`)) return false;
  try {
    const result = await loadComments(url, { pages: 1 });
    return Boolean(result && result.comments && result.comments.length);
  } catch (error) {
    log(`comments warm failed: ${(error as Error).message}`);
    return false;
  }
}

commentsRouter.get('/comments/warm', (req, res) => {
  const key = videoKey(String(req.query.url || ''));
  res.json({ cached: Boolean(fromMemo(key)), queue: queue.length });
});
