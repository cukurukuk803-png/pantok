import path from 'path';
import { CACHE_DIR } from './config';
import { readJsonFile, writeJsonFile } from './cache';
import * as embed from './tiktok/embed';
import * as web from './tiktok/web';
import { mergeVideos, poolSize, loadPool } from './pool';
import { runPool, slugify, uniquePush } from './util';
import type { CrawlState, VideoItem } from './types';

function statePath(categoryId: string): string {
  return path.join(CACHE_DIR, `crawl_${categoryId}.json`);
}

export function loadCrawlState(categoryId: string): CrawlState {
  const state = readJsonFile<Partial<CrawlState> | null>(statePath(categoryId), null) || {};
  return {
    tags: Array.isArray(state.tags) ? state.tags : [],
    authors: Array.isArray(state.authors) ? state.authors : [],
    tag_cursor: Number(state.tag_cursor) || 0,
    author_cursor: Number(state.author_cursor) || 0,
    updated_at: Number(state.updated_at) || 0,
  };
}

function saveCrawlState(categoryId: string, state: CrawlState): void {
  state.updated_at = Date.now();
  writeJsonFile(statePath(categoryId), state);
}

export interface CrawlResult {
  fetched: number;
  newVideos: number;
  tags: number;
  authors: number;
  pool: number;
}

export async function crawlCategory(
  categoryId: string,
  options: { tagBudget?: number; authorBudget?: number; concurrency?: number } = {}
): Promise<CrawlResult> {
  const state = loadCrawlState(categoryId);
  const staticTags = embed.TAG_MAP[categoryId] || [];
  const allTags = [...new Set([...staticTags, ...state.tags])];
  const tagBudget = Math.min(options.tagBudget || 10, allTags.length);
  const authorBudget = options.authorBudget || 10;
  const concurrency = options.concurrency || 5;

  const tags: string[] = [];
  for (let i = 0; i < tagBudget; i++) tags.push(allTags[(state.tag_cursor + i) % allTags.length] as string);
  state.tag_cursor = allTags.length ? (state.tag_cursor + tags.length) % allTags.length : 0;

  const tagResults = await runPool(tags, concurrency, (tag) => embed.videosForTag(tag));
  const videos: VideoItem[] = [];
  const seen = new Set<string>();
  const authors: string[] = [];
  for (const result of tagResults) {
    if (!result.ok) continue;
    for (const video of result.value) {
      if (!video || !video.video_id) continue;
      uniquePush(authors, video.author || null, 500);
      if (seen.has(video.video_id)) continue;
      seen.add(video.video_id);
      videos.push(video);
    }
  }

  const authorPool = [...new Set([...state.authors, ...authors])];
  const pickedAuthors: string[] = [];
  for (let i = 0; i < Math.min(authorBudget, authorPool.length); i++) {
    pickedAuthors.push(authorPool[(state.author_cursor + i) % authorPool.length] as string);
  }
  state.author_cursor = authorPool.length ? (state.author_cursor + pickedAuthors.length) % authorPool.length : 0;

  const authorResults = await runPool(pickedAuthors, Math.min(concurrency, 4), (author) => web.fetchUserEmbed(author));
  for (const result of authorResults) {
    if (!result.ok) continue;
    for (const video of result.value) {
      if (!video || !video.video_id) continue;
      if (seen.has(video.video_id)) continue;
      seen.add(video.video_id);
      videos.push({ ...video, category: categoryId });
    }
  }

  for (const author of authors) uniquePush(state.authors, author, 400);
  const before = poolSize(categoryId);
  const merged = mergeVideos(categoryId, videos.map((video) => ({ ...video, category: categoryId })));
  const after = Object.keys(merged.videos).length;

  const hashtags: string[] = [];
  for (const video of Object.values(merged.videos)) {
    for (const tag of Array.isArray(video.hashtags) ? video.hashtags : []) uniquePush(hashtags, slugify(tag), 200);
  }
  for (const tag of hashtags) {
    if (tag.length < 3) continue;
    if (staticTags.includes(tag) || state.tags.includes(tag)) continue;
    uniquePush(state.tags, tag, 200);
  }
  saveCrawlState(categoryId, state);

  return {
    fetched: videos.length,
    newVideos: after - before,
    tags: tags.length,
    authors: pickedAuthors.length,
    pool: after,
  };
}

export function poolStats(categoryId: string): { pool: number; tags: number; authors: number } {
  const state = loadCrawlState(categoryId);
  return { pool: Object.keys(loadPool(categoryId).videos).length, tags: state.tags.length, authors: state.authors.length };
}
