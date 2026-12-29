import fs from 'fs';
import path from 'path';
import { CACHE_DIR, META_DIR } from './config';
import { readJsonFile, writeJsonFile } from './cache';
import { fetchText } from './tiktok/web';
import { decodeEntities, num, runPool } from './util';
import type { PoolState, VideoItem, VideoMeta } from './types';

const POOL_CAP = 8000;
const POOL_MAX_CATEGORIES = 40;
const poolCache = new Map<string, { mtime: number; size: number; data: PoolState }>();
const META_TTL = 30 * 24 * 3600 * 1000;

function poolPath(categoryId: string): string {
  return path.join(CACHE_DIR, `pool_${categoryId}.json`);
}

function metaPath(videoId: string): string {
  return path.join(META_DIR, `${videoId}.json`);
}

export function loadPool(categoryId: string): PoolState {
  const file = poolPath(categoryId);
  let stat: fs.Stats | null = null;
  try {
    stat = fs.statSync(file);
  } catch {
    return { updated_at: 0, videos: {} };
  }
  const cached = poolCache.get(categoryId);
  if (cached && cached.mtime === stat.mtimeMs && cached.size === stat.size) return cached.data;
  const data = readJsonFile<PoolState | null>(file, null);
  if (!data || typeof data !== 'object' || !data.videos) return { updated_at: 0, videos: {} };
  if (poolCache.size >= POOL_MAX_CATEGORIES) {
    const oldest = poolCache.keys().next().value;
    if (oldest) poolCache.delete(oldest);
  }
  poolCache.set(categoryId, { mtime: stat.mtimeMs, size: stat.size, data });
  return data;
}

export function readMeta(videoId: string): VideoMeta | null {
  const data = readJsonFile<{ saved_at: number; meta: VideoMeta } | null>(metaPath(videoId), null);
  if (!data || !data.meta) return null;
  return data.meta;
}

export function saveMeta(videoId: string, meta: VideoMeta): void {
  writeJsonFile(metaPath(videoId), { saved_at: Date.now(), meta });
}

export function applyMeta(video: VideoItem, meta: VideoMeta | null): VideoItem {
  if (!meta) return video;
  if (meta.title) video.title = meta.title;
  if (meta.like_count != null) video.like_count = meta.like_count;
  if (meta.comment_count != null) video.comment_count = meta.comment_count;
  if (meta.share_count != null) video.share_count = meta.share_count;
  if (meta.play_count != null) video.play_count = meta.play_count;
  if (meta.duration != null) video.duration = meta.duration;
  if (meta.creator_time) video.creator_time = meta.creator_time;
  if (meta.music) video.music = meta.music;
  if (meta.cover && !video.cover) video.cover = meta.cover;
  if (meta.hashtags && meta.hashtags.length) video.hashtags = meta.hashtags;
  if (meta.play_url) video.play_url = meta.play_url;
  if (meta.author) video.author = meta.author;
  video.enriched = true;
  return video;
}

export function mergeVideos(categoryId: string, videos: VideoItem[]): PoolState {
  const state = loadPool(categoryId);
  const now = Date.now();
  for (const video of videos) {
    if (!video || !video.video_id) continue;
    const existing = state.videos[video.video_id] || {};
    const merged: VideoItem = { ...existing, ...video };
    if (!merged.category) merged.category = categoryId;
    if (!merged.first_seen_at) merged.first_seen_at = now;
    merged.last_seen_at = now;
    applyMeta(merged, readMeta(video.video_id));
    state.videos[video.video_id] = merged;
  }
  const ids = Object.keys(state.videos);
  if (ids.length > POOL_CAP) {
    ids.sort((a, b) => (state.videos[a]?.last_seen_at || 0) - (state.videos[b]?.last_seen_at || 0));
    for (const id of ids.slice(0, ids.length - POOL_CAP)) delete state.videos[id];
  }
  state.updated_at = now;
  writeJsonFile(poolPath(categoryId), state);
  poolCache.delete(categoryId);
  return state;
}

export function poolVideos(categoryId: string): VideoItem[] {
  return Object.values(loadPool(categoryId).videos);
}

export function poolSize(categoryId: string): number {
  return Object.keys(loadPool(categoryId).videos).length;
}

export function totalPoolSize(categoryIds: string[]): number {
  return categoryIds.reduce((sum, id) => sum + poolSize(id), 0);
}

export function buildMetaFromItem(item: Record<string, unknown> | null): VideoMeta | null {
  if (!item) return null;
  const stats = (item.stats || {}) as Record<string, unknown>;
  const video = (item.video || {}) as Record<string, unknown>;
  const author = (item.author || {}) as Record<string, unknown>;
  const music = (item.music || {}) as Record<string, unknown>;
  const hashtags: string[] = [];
  if (Array.isArray(item.textExtra)) {
    for (const extra of item.textExtra as Array<Record<string, unknown>>) {
      if (extra && extra.hashtagName) hashtags.push(String(extra.hashtagName));
    }
  }
  if (!hashtags.length && Array.isArray(item.challenges)) {
    for (const challenge of item.challenges as Array<Record<string, unknown>>) {
      if (challenge && challenge.title) hashtags.push(String(challenge.title));
    }
  }
  return {
    title: (item.desc as string) || null,
    author: (author.uniqueId as string) || null,
    cover: (video.cover as string) || (video.originCover as string) || null,
    play_url: (video.playAddr as string) || null,
    duration: num(video.duration),
    play_count: num(stats.playCount),
    like_count: num(stats.diggCount),
    comment_count: num(stats.commentCount),
    share_count: num(stats.shareCount),
    creator_time: item.createTime ? new Date(Number(item.createTime) * 1000).toISOString() : null,
    music: music.title || music.authorName
      ? { title: String(music.title || ''), author: String(music.authorName || ''), url: null }
      : null,
    hashtags: [...new Set(hashtags)],
  };
}

export function extractItem(html: string): Record<string, unknown> | null {
  const match = String(html).match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) return null;
  try {
    const data = JSON.parse(decodeEntities(match[1] as string)) as Record<string, unknown>;
    const scope = (data.__DEFAULT_SCOPE__ || {}) as Record<string, unknown>;
    const detail = (scope['webapp.video-detail'] || {}) as Record<string, unknown>;
    const info = (detail.itemInfo || {}) as Record<string, unknown>;
    return (info.itemStruct as Record<string, unknown>) || null;
  } catch {
    return null;
  }
}

export async function fetchMeta(videoId: string, timeoutMs = 20000): Promise<VideoMeta | null> {
  try {
    const html = await fetchText(`https://www.tiktok.com/@i/video/${videoId}`, timeoutMs);
    const item = extractItem(html);
    const meta = buildMetaFromItem(item);
    if (meta) saveMeta(videoId, meta);
    return meta;
  } catch {
    return null;
  }
}

export async function enrichPool(categoryId: string, options: { max?: number; concurrency?: number } = {}): Promise<number> {
  const state = loadPool(categoryId);
  const candidates = Object.values(state.videos)
    .filter((video) => !video.enriched && !readMeta(video.video_id))
    .sort((a, b) => (b.last_seen_at || 0) - (a.last_seen_at || 0))
    .slice(0, options.max || 12);
  if (!candidates.length) return 0;
  let done = 0;
  await runPool(candidates, options.concurrency || 4, async (video) => {
    const meta = await fetchMeta(video.video_id);
    if (meta) {
      done++;
      const existing = state.videos[video.video_id];
      if (existing) applyMeta(existing, meta);
    }
  });
  if (done) {
    state.updated_at = Date.now();
    writeJsonFile(poolPath(categoryId), state);
  }
  return done;
}

export async function enrichIds(videos: VideoItem[], options: { concurrency?: number; max?: number } = {}): Promise<number> {
  const targets = videos.filter((video) => video && video.video_id && !video.title && !readMeta(video.video_id)).slice(0, options.max || 8);
  let done = 0;
  await runPool(targets, options.concurrency || 3, async (video) => {
    const meta = await fetchMeta(video.video_id);
    if (meta) {
      done++;
      applyMeta(video, meta);
    }
  });
  return done;
}

export function fsMetaCount(): number {
  try {
    return fs.readdirSync(META_DIR).filter((name) => name.endsWith('.json')).length;
  } catch {
    return 0;
  }
}
