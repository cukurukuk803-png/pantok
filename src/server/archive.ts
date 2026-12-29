import fs from 'fs';
import path from 'path';
import { CACHE_DIR, CATEGORIES, CATEGORY_IDS } from './config';
import { loadPool } from './pool';
import { readCacheEntry, readJsonFile, writeJsonFile } from './cache';
import { refreshCategory, refreshTrending } from './scheduler';
import { refreshExternalDramas } from './dramas';
import { warmComment } from './routes/comments';
import { log } from './util';
import type { VideoItem } from './types';

interface CollectorState {
  cursor: number;
  runs: number;
  last_run: number;
  last_result?: Record<string, unknown> | null;
}

interface ArchiveSnapshot {
  at: number;
  items: VideoItem[];
  counts: Record<string, number>;
  comments: number;
}

const STATE_FILE = path.join(CACHE_DIR, '_collector_state.json');
const SNAPSHOT_TTL = 5 * 60 * 1000;
let snapshot: ArchiveSnapshot | null = null;
let building: Promise<ArchiveSnapshot> | null = null;

function countCommentFiles(): number {
  try {
    return fs.readdirSync(CACHE_DIR).filter((name) => name.startsWith('comments_') && !name.includes('.tmp')).length;
  } catch {
    return 0;
  }
}

function buildSnapshot(): Promise<ArchiveSnapshot> {
  if (building) return building;
  const task = (async () => {
    const ids = CATEGORIES.map((category) => category.id).concat('trending');
    const merged = new Map<string, VideoItem>();
    const counts: Record<string, number> = {};
    for (const id of ids) {
      const videos = Object.values(loadPool(id).videos);
      counts[id] = videos.length;
      for (const video of videos) {
        if (!video || !video.video_id) continue;
        if (!video.play_url && !video.video_url) continue;
        const existing = merged.get(video.video_id);
        if (!existing || (video.last_seen_at || 0) > (existing.last_seen_at || 0)) {
          merged.set(video.video_id, { ...video, category: existing?.category || video.category || id });
        }
      }
    }
    const result: ArchiveSnapshot = {
      at: Date.now(),
      items: [...merged.values()],
      counts,
      comments: countCommentFiles(),
    };
    snapshot = result;
    return result;
  })();
  building = task;
  task.finally(() => {
    building = null;
  });
  return task;
}

export interface ArchiveQuery {
  q?: string;
  category?: string;
  sort?: string;
  page: number;
  limit: number;
}

export interface ArchiveResult {
  items: Array<VideoItem & { comments_ready?: boolean }>;
  total: number;
  page: number;
  limit: number;
  has_more: boolean;
  stats: {
    total: number;
    categories: Array<{ id: string; label: string; count: number }>;
    comments: number;
    last_scan: string | null;
  };
}

function matches(video: VideoItem, needle: string): boolean {
  if (!needle) return true;
  const haystack = [
    video.title || '',
    video.author || '',
    ...(video.hashtags || []),
    video.category || '',
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(needle);
}

export async function queryArchive(query: ArchiveQuery): Promise<ArchiveResult> {
  let data = snapshot;
  if (!data || Date.now() - data.at > SNAPSHOT_TTL) data = await buildSnapshot();
  const needle = String(query.q || '').trim().toLowerCase().slice(0, 80);
  const category = query.category && CATEGORY_IDS.has(query.category) ? query.category : '';
  let items = data.items;
  if (category) items = items.filter((video) => video.category === category);
  if (needle) items = items.filter((video) => matches(video, needle));

  const sort = query.sort || 'fresh';
  const scored = [...items];
  scored.sort((a, b) => {
    if (sort === 'popular') return (Number(b.like_count) || 0) - (Number(a.like_count) || 0);
    if (sort === 'played') return (Number(b.play_count) || 0) - (Number(a.play_count) || 0);
    return (Number(b.last_seen_at) || 0) - (Number(a.last_seen_at) || 0);
  });

  const start = (query.page - 1) * query.limit;
  const pageItems = scored.slice(start, start + query.limit);
  const withComments = pageItems.map((video) => ({
    ...video,
    comments_ready: Boolean(readCacheEntry(`comments_${video.video_id}`)),
  }));
  const state = readJsonFile<CollectorState | null>(STATE_FILE, null);
  return {
    items: withComments,
    total: scored.length,
    page: query.page,
    limit: query.limit,
    has_more: start + query.limit < scored.length,
    stats: {
      total: data.items.length,
      categories: CATEGORIES.map((category) => ({
        id: category.id,
        label: category.label,
        count: data.counts[category.id] || 0,
      })),
      comments: data.comments,
      last_scan: state?.last_run ? new Date(state.last_run).toISOString() : null,
    },
  };
}

export function collectorState(): CollectorState {
  return readJsonFile<CollectorState>(STATE_FILE, { cursor: 0, runs: 0, last_run: 0 });
}

function saveState(state: CollectorState): void {
  writeJsonFile(STATE_FILE, state);
}

function pickComments(id: string, max: number): VideoItem[] {
  return Object.values(loadPool(id).videos)
    .filter((video) => video.video_id && (video.video_url || video.play_url))
    .filter((video) => !readCacheEntry(`comments_${video.video_id}`))
    .sort((a, b) => (b.last_seen_at || 0) - (a.last_seen_at || 0))
    .slice(0, max);
}

export interface CollectResult {
  ok: boolean;
  runs: number;
  categories: string[];
  comments: number;
  trending: boolean;
  dramas: number;
  took_ms: number;
}

let collectionRunning: Promise<CollectResult> | null = null;

export function runCollection(): Promise<CollectResult> {
  if (collectionRunning) return collectionRunning;
  collectionRunning = runCollectionInner().finally(() => {
    collectionRunning = null;
  });
  return collectionRunning;
}

async function runCollectionInner(): Promise<CollectResult> {
  const started = Date.now();
  const state = collectorState();
  const ids = CATEGORIES.map((category) => category.id);
  const selected: string[] = [];
  for (let i = 0; i < 2; i++) {
    const id = ids[(state.cursor + i) % ids.length];
    if (id && !selected.includes(id)) selected.push(id);
  }
  state.cursor = (state.cursor + selected.length) % ids.length;
  state.runs += 1;

  let commentJobs = 0;
  for (const id of selected) {
    try {
      await refreshCategory(id, { tagBudget: 10, authorBudget: 10, enrich: 6 });
    } catch (error) {
      log(`collector category ${id}: ${(error as Error).message}`);
    }
    for (const video of pickComments(id, 2)) {
      const url = video.video_url || (video.video_id ? `https://www.tiktok.com/@i/video/${video.video_id}` : '');
      if (!url) continue;
      try {
        if (await warmComment(url)) commentJobs++;
      } catch (error) {
        log(`collector comments ${video.video_id}: ${(error as Error).message}`);
      }
    }
  }

  let dramaCount = 0;
  try {
    const result = await refreshExternalDramas();
    dramaCount = result.added;
  } catch (error) {
    log(`collector external drama: ${(error as Error).message}`);
  }

  let trending = false;
  if (state.runs % 4 === 0) {
    try {
      await refreshTrending();
      trending = true;
    } catch (error) {
      log(`collector trending: ${(error as Error).message}`);
    }
  }

  state.last_run = Date.now();
  const result: CollectResult = {
    ok: true,
    runs: state.runs,
    categories: selected,
    comments: commentJobs,
    trending,
    dramas: dramaCount,
    took_ms: Date.now() - started,
  };
  state.last_result = result as unknown as Record<string, unknown>;
  saveState(state);
  snapshot = null;
  return result;
}
