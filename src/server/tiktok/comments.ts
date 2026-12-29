import fs from 'fs';
import os from 'os';
import path from 'path';
import type { CommentItem, CommentsResult } from '../types';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const PAGE_TIMEOUT = 60000;

type ChromiumBrowser = {
  newContext(options: Record<string, unknown>): Promise<{ newPage(): Promise<PageLike> }>;
  close(): Promise<void>;
};
type PageLike = {
  goto(url: string, options: Record<string, unknown>): Promise<{ status(): number } | null>;
  waitForTimeout(ms: number): Promise<void>;
  evaluate<T>(fn: (arg: { id: string; wantReplies: boolean; maxPages: number }) => Promise<T>, arg: { id: string; wantReplies: boolean; maxPages: number }): Promise<T>;
};

function chromiumLauncher(): { launch(options: Record<string, unknown>): Promise<ChromiumBrowser> } {
  return require('playwright-core').chromium;
}

function findChrome(): string | null {
  const candidates: string[] = [];
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
  const cache = path.join(os.homedir(), '.cache', 'ms-playwright');
  try {
    for (const dir of fs.readdirSync(cache)) {
      if (!dir.startsWith('chromium')) continue;
      const base = path.join(cache, dir);
      for (const sub of fs.readdirSync(base)) {
        for (const bin of ['chrome', 'headless_shell']) candidates.push(path.join(base, sub, bin));
      }
    }
  } catch {
    /* no cache */
  }
  for (const p of ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome']) candidates.push(p);
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    } catch {
      /* next */
    }
  }
  return null;
}

export function extractVideoId(input: string): string | null {
  const value = String(input || '');
  const match = value.match(/video\/(\d{6,})/);
  if (match) return match[1] as string;
  return /^\d{6,}$/.test(value) ? value : null;
}

function toDate(seconds: unknown): string | null {
  const n = Number(seconds);
  if (!Number.isFinite(n) || n <= 0) return null;
  return new Date(n * 1000).toISOString().slice(0, 10);
}

function handleOf(user: Record<string, unknown> | undefined): string {
  if (!user) return '@unknown';
  if (user.unique_id) return `@${user.unique_id}`;
  return (user.nickname as string) || '@unknown';
}

function mapComment(raw: Record<string, unknown>): CommentItem {
  const user = (raw.user || {}) as Record<string, unknown>;
  return {
    comment_id: (raw.cid as string) || null,
    user: handleOf(user),
    text: (raw.text as string) || '',
    likes: Number(raw.digg_count) || 0,
    reply_count: Number(raw.reply_comment_total) || 0,
    created_at: toDate(raw.create_time),
  };
}

async function withPage<T>(fn: (page: PageLike) => Promise<T>): Promise<T> {
  const launcher = chromiumLauncher();
  const executablePath = findChrome();
  const browser = await launcher.launch({
    headless: true,
    executablePath: executablePath || undefined,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-blink-features=AutomationControlled'],
  });
  try {
    const context = await browser.newContext({ userAgent: UA, locale: 'en-US', viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    return await fn(page);
  } finally {
    try {
      await browser.close();
    } catch {
      /* ignore */
    }
  }
}

interface RawCommentsPayload {
  ok: boolean;
  reason?: string;
  comments?: Record<string, unknown>[];
  replies?: Record<string, Record<string, unknown>[]>;
  item?: Record<string, unknown> | null;
}

export async function fetchComments(input: string, options: { replies?: boolean; pages?: number } = {}): Promise<CommentsResult> {
  const videoId = extractVideoId(input);
  if (!videoId) throw new Error('video_id_not_found');
  const withReplies = Boolean(options.replies);
  const maxPages = Math.max(1, Math.min(Number(options.pages) || 6, 10));
  const candidates: string[] = [];
  if (/^https?:\/\//i.test(input) && /tiktok\.com/i.test(input)) candidates.push(String(input).split('?')[0] as string);
  candidates.push(`https://www.tiktok.com/@tiktok/video/${videoId}`);

  return withPage(async (page) => {
    let loaded = false;
    for (const candidate of candidates) {
      try {
        const response = await page.goto(candidate, { waitUntil: 'domcontentloaded', timeout: PAGE_TIMEOUT });
        if (response && response.status() < 400) {
          loaded = true;
          break;
        }
      } catch {
        /* next */
      }
    }
    if (!loaded) throw new Error('page_load_failed');
    await page.waitForTimeout(3500);

    const payload = await page.evaluate<RawCommentsPayload>(async ({ id, wantReplies, maxPages }) => {
      const query = (cursor: number, count: number) => `aweme_id=${id}&count=${count}&cursor=${cursor}&aid=1988&app_language=en&region=US`;
      async function getJson(url: string): Promise<Record<string, unknown> | null> {
        try {
          const response = await fetch(url, { headers: { Accept: 'application/json' } });
          if (!response.ok) return null;
          return (await response.json()) as Record<string, unknown>;
        } catch {
          return null;
        }
      }
      let first: Record<string, unknown> | null = null;
      for (let attempt = 0; attempt < 6 && !first; attempt++) {
        if (attempt) await new Promise((resolve) => setTimeout(resolve, 1500));
        const candidate = await getJson(`/api/comment/list/?${query(0, 20)}`);
        if (candidate && Array.isArray(candidate.comments)) {
          first = candidate;
          break;
        }
      }
      if (!first) return { ok: false, reason: 'request_failed' };
      const all = (first.comments as Record<string, unknown>[]).slice();
      let cursor = Number(first.cursor) || 0;
      let guard = 0;
      while (first.has_more && guard < 5 && guard < maxPages - 1) {
        const next = await getJson(`/api/comment/list/?${query(cursor, 20)}`);
        if (!next || !Array.isArray(next.comments) || !next.comments.length) break;
        all.push(...(next.comments as Record<string, unknown>[]));
        cursor = Number(next.cursor) || 0;
        guard++;
      }
      const replies: Record<string, Record<string, unknown>[]> = {};
      if (wantReplies) {
        for (const comment of all.slice(0, 25)) {
          const total = Number(comment.reply_comment_total) || 0;
          if (!total) continue;
          const replyData = await getJson(`/api/comment/list/reply/?aweme_id=${id}&comment_id=${comment.cid}&count=20&cursor=0&aid=1988&app_language=en&region=US`);
          if (replyData && Array.isArray(replyData.comments)) replies[String(comment.cid)] = replyData.comments as Record<string, unknown>[];
        }
      }
      return { ok: true, comments: all, replies };
    }, { id: videoId, wantReplies: withReplies, maxPages });

    if (!payload || !payload.ok) throw new Error(payload && payload.reason ? payload.reason : 'comment_fetch_failed');

    const comments = (payload.comments || []).map((raw) => {
      const mapped = mapComment(raw);
      if (withReplies) {
        const replies = payload.replies ? payload.replies[String(raw.cid)] : undefined;
        if (Array.isArray(replies)) {
          mapped.replies = replies.map((reply) => {
            const user = (reply.user || {}) as Record<string, unknown>;
            return {
              reply_id: (reply.cid as string) || null,
              user: handleOf(user),
              text: (reply.text as string) || '',
              likes: Number(reply.digg_count) || 0,
              created_at: toDate(reply.create_time),
            };
          });
        }
      }
      return mapped;
    });

    return {
      status: 'sukses',
      source: 'tiktok-web-api',
      post: {
        video_id: videoId,
        author: null,
        caption: null,
        play_count: null,
        like_count: null,
        comment_count: comments.length,
        share_count: null,
        created_at: null,
      },
      total_fetched: comments.length,
      with_replies: withReplies,
      comments,
    };
  });
}
