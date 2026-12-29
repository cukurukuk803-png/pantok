import { Router } from 'express';
import { CATEGORIES, CATEGORY_IDS } from '../config';
import { readCacheEntry } from '../cache';
import { readDramaCatalog, type DramaSource } from '../dramas';
import { buildPersonalizedFeed } from '../personalization';
import { ensureCategoryFresh } from '../scheduler';
import { fisherYates, clampInt } from '../util';
import { readSession } from './session';
import type { DramaCard, FeedItem, VideoItem } from '../types';

export const feedRouter = Router();

const DRAMA_EVERY = 5;

function diversify(videos: VideoItem[]): VideoItem[] {
  const limit = Math.min(videos.length, 800);
  const pool = videos.slice(0, limit);
  const out: VideoItem[] = [];
  const authorRecent: string[] = [];
  let lastCategory = '';
  let categoryRun = 0;
  while (pool.length) {
    let pick = 0;
    let pickedAny = false;
    for (let i = 0; i < pool.length; i++) {
      const video = pool[i] as VideoItem;
      const author = String(video.author || '').toLowerCase();
      const category = String(video.category || '');
      const repeats = author ? authorRecent.filter((item) => item === author).length : 0;
      const sameCategory = category !== '' && category === lastCategory;
      if ((author && repeats >= 2) || (sameCategory && categoryRun >= 2)) continue;
      pick = i;
      pickedAny = true;
      break;
    }
    if (!pickedAny) pick = 0;
    const [picked] = pool.splice(pick, 1);
    if (!picked) break;
    out.push(picked);
    const author = String(picked.author || '').toLowerCase();
    if (author) {
      authorRecent.push(author);
      if (authorRecent.length > 10) authorRecent.shift();
    }
    const category = String(picked.category || '');
    if (category && category === lastCategory) categoryRun += 1;
    else {
      lastCategory = category;
      categoryRun = 1;
    }
  }
  if (videos.length > limit) out.push(...videos.slice(limit));
  return out;
}

function toDramaCard(drama: DramaSource): DramaCard {
  return {
    type: 'drama',
    drama_id: drama.drama_id,
    title: drama.title,
    cover_url: drama.cover_url || drama.thumbnail_url || '',
    thumbnail_url: drama.thumbnail_url || null,
    description: drama.description || null,
    genre: Array.isArray(drama.genre) ? drama.genre.filter(Boolean).join(', ') : drama.genre || null,
    category_name: drama.category_name || null,
    tags: Array.isArray(drama.tags) ? drama.tags : [],
    total_episodes: drama.total_episodes ?? null,
    rating: drama.rating ?? null,
    drama_status: drama.drama_status || null,
    web_url: drama.web_url || null,
    view_count: drama.view_count ?? null,
    source: drama.source,
    source_label: drama.source_label,
    external: Boolean(drama.external),
  };
}

interface FeedSnapshot {
  at: number;
  combined: FeedItem[];
  poolSize: number;
  warming: boolean;
}

const FEED_TTL = 15000;
const ANON_TTL = 5 * 60 * 1000;
const FEED_CACHE_MAX = 300;
const feedCache = new Map<string, FeedSnapshot>();
const feedJobs = new Map<string, Promise<FeedSnapshot>>();

function buildSnapshot(session: ReturnType<typeof readSession>, selected: string[], seedId: string): FeedSnapshot {
  let warming = false;
  for (const id of selected) {
    if (!readCacheEntry(`category_${id}`) && !readCacheEntry(`pool_${id}`)) warming = true;
    ensureCategoryFresh(id);
  }

  const { videos, poolSize } = buildPersonalizedFeed(session, selected);
  const dramas = readDramaCatalog().filter((drama) => drama && drama.drama_id && drama.cover_url);
  const seed = `${seedId}:${new Date().toISOString().slice(0, 13)}`;
  const dramaPool = fisherYates(dramas, `${seed}:drama`);

  const playable = videos.filter((video) => video.play_url || video.video_url);
  const rest = videos.filter((video) => !video.play_url && !video.video_url);
  const ordered = diversify([...playable, ...rest]);
  const combined: FeedItem[] = [];
  let dramaIndex = 0;
  for (let i = 0; i < ordered.length; i++) {
    combined.push(ordered[i] as FeedItem);
    if ((i + 1) % DRAMA_EVERY === 0 && dramaPool.length) {
      combined.push(toDramaCard(dramaPool[dramaIndex % dramaPool.length] as DramaSource));
      dramaIndex++;
    }
  }
  return { at: Date.now(), combined, poolSize, warming: warming && combined.length === 0 };
}

function pruneFeedCache(): void {
  while (feedCache.size > FEED_CACHE_MAX) {
    const oldest = feedCache.keys().next().value;
    if (!oldest) break;
    feedCache.delete(oldest);
  }
}

feedRouter.get('/fyp', (req, res) => {
  const page = clampInt(req.query.page, 1, 1, 2000);
  const limit = clampInt(req.query.limit, 20, 1, 50);
  const session = readSession(req);
  const selected = session && session.categories.length ? session.categories.filter((id) => CATEGORY_IDS.has(id)) : CATEGORIES.map((c) => c.id);
  const personalized = Boolean(session && ((session.events?.length || 0) > 0 || (session.seen_ids?.length || 0) > 0));
  const seedId = personalized ? (session?.session_id as string) : 'anon';
  const key = personalized
    ? [session?.session_id || 'guest', selected.join(','), session?.events?.length || 0, session?.seen_ids?.length || 0].join(':')
    : `anon:${selected.join(',')}`;

  const send = (snapshot: FeedSnapshot): void => {
    const start = (page - 1) * limit;
    const items = snapshot.combined.slice(start, start + limit);
    res.json({
      page,
      limit,
      total: snapshot.combined.length,
      pool_size: snapshot.poolSize,
      has_more: start + limit < snapshot.combined.length,
      items,
      cache_warming: snapshot.warming,
    });
  };

  const hit = feedCache.get(key);
  if (hit && Date.now() - hit.at < (personalized ? FEED_TTL : ANON_TTL)) {
    send(hit);
    return;
  }

  let job = feedJobs.get(key);
  if (!job) {
    job = Promise.resolve().then(() => buildSnapshot(session, selected, seedId));
    feedJobs.set(key, job);
    void job.finally(() => feedJobs.delete(key));
  }
  job
    .then((snapshot) => {
      feedCache.set(key, snapshot);
      pruneFeedCache();
      if (!res.headersSent) send(snapshot);
    })
    .catch(() => {
      if (!res.headersSent) res.status(503).json({ error: 'feed_unavailable' });
    });
});

export function warmFeed(categories: string[]): void {
  const key = `anon:${categories.join(',')}`;
  const hit = feedCache.get(key);
  if (hit && Date.now() - hit.at < ANON_TTL - 60000) return;
  const snapshot = buildSnapshot(null, categories, 'anon');
  feedCache.set(key, snapshot);
}

feedRouter.get('/trending', (_req, res) => {
  const entry = readCacheEntry('trending');
  if (!entry) {
    res.json({ items: [], cached_at: null });
    return;
  }
  res.json({ items: entry.data, cached_at: new Date(entry.cached_at).toISOString() });
});
