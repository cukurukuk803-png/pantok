import fs from 'fs';
import path from 'path';
import cron from 'node-cron';
import { CATEGORIES, CATEGORY_IDS, CACHE_DIR, TRENDING_QUERIES } from './config';
import { isCacheExpired, readCacheEntry, readJsonFile, writeCache, writeJsonFile } from './cache';
import { runScraper } from './scraper';
import { crawlCategory } from './crawler';
import { enrichPool, poolSize, mergeVideos, poolVideos } from './pool';
import { refreshExternalDramas } from './dramas';
import * as embed from './tiktok/embed';
import { fisherYates, log } from './util';
import type { VideoItem } from './types';

const scraperJobs = new Map<string, Promise<unknown>>();
const categoryJobs = new Map<string, Promise<unknown>>();
let isRefreshing = false;
let scraperSearchAvailable = String(process.env.PANTOK_FEED_SOURCE || 'auto') !== 'embed';
let enrichCursor = 0;

function activeFile(): string {
  return path.join(CACHE_DIR, '_active_categories.json');
}

export function markActiveCategories(ids: string[]): void {
  const current = readJsonFile<Record<string, number>>(activeFile(), {});
  const now = Date.now();
  for (const id of ids) if (CATEGORY_IDS.has(id)) current[id] = now;
  writeJsonFile(activeFile(), current);
}

export function getActiveCategories(): string[] {
  const current = readJsonFile<Record<string, number>>(activeFile(), {});
  const cutoff = Date.now() - 24 * 3600 * 1000;
  const active: string[] = [];
  const pruned: Record<string, number> = {};
  for (const [id, at] of Object.entries(current)) {
    if (!CATEGORY_IDS.has(id)) continue;
    if (Number(at) >= cutoff) {
      active.push(id);
      pruned[id] = Number(at);
    }
  }
  writeJsonFile(activeFile(), pruned);
  return active;
}

export function categoryCacheFromPool(id: string): VideoItem[] {
  const videos = poolVideos(id);
  if (!videos.length) return [];
  return fisherYates(videos, `category:${id}:${Math.floor(Date.now() / (30 * 60 * 1000))}`);
}

export function refreshCategory(id: string, options: { tagBudget?: number; authorBudget?: number; enrich?: number } = {}): Promise<VideoItem[] | null> {
  const existing = categoryJobs.get(id);
  if (existing) return existing as Promise<VideoItem[] | null>;
  const category = CATEGORIES.find((item) => item.id === id);
  if (!category) return Promise.resolve(null);

  const job = (async () => {
    let collected: VideoItem[] = [];
    if (scraperSearchAvailable) {
      try {
        const result = await runScraper<{ results?: VideoItem[] }>(
          ['tiktoksearch', category.query, '--limit', '15', '--json', '--pages', '5', '--timeout', '120'],
          180000
        );
        if (result && Array.isArray(result.results) && result.results.length) {
          collected = result.results;
          log(`category ${id}: ${collected.length} videos (scraper)`);
        } else {
          log(`category ${id}: scraper empty, using crawler`);
          scraperSearchAvailable = false;
        }
      } catch (error) {
        log(`category ${id}: scraper failed (${(error as Error).message}), using crawler`);
        scraperSearchAvailable = false;
      }
    }
    if (collected.length) {
      mergeVideos(id, collected.map((video) => ({ ...video, category: id })));
    } else {
      try {
        const result = await crawlCategory(id, {
          tagBudget: options.tagBudget || 12,
          authorBudget: options.authorBudget || 12,
          concurrency: 5,
        });
        log(`category ${id}: crawl fetched ${result.fetched} (+${result.newVideos}) tags=${result.tags} authors=${result.authors} pool=${result.pool}`);
      } catch (error) {
        log(`category ${id}: crawl failed (${(error as Error).message})`);
      }
    }
    enrichPool(id, { max: options.enrich || 12, concurrency: 3 }).catch(() => undefined);
    const fromPool = categoryCacheFromPool(id);
    if (fromPool.length) {
      writeCache(`category_${id}`, fromPool, 30);
      return fromPool;
    }
    return null;
  })();

  categoryJobs.set(id, job);
  job.finally(() => categoryJobs.delete(id));
  return job;
}

export function refreshTrending(): Promise<VideoItem[]> {
  const existing = scraperJobs.get('trending');
  if (existing) return existing as Promise<VideoItem[]>;
  const job = (async () => {
    const merged: VideoItem[] = [];
    const seen = new Set<string>();
    if (scraperSearchAvailable) {
      for (const query of TRENDING_QUERIES) {
        try {
          const result = await runScraper<{ results?: VideoItem[] }>(
            ['tiktoksearch', query, '--limit', '18', '--json', '--pages', '4', '--timeout', '120'],
            180000
          );
          for (const video of result.results || []) {
            if (!video.video_id || seen.has(video.video_id)) continue;
            seen.add(video.video_id);
            merged.push({ ...video, category: 'trending' });
          }
        } catch (error) {
          log(`trending query "${query}": ${(error as Error).message}`);
        }
      }
    }
    if (!merged.length) {
      try {
        const fallback = await embed.videosForCategory('trending', { tagCount: 10, concurrency: 5 });
        for (const video of fallback) {
          if (!video.video_id || seen.has(video.video_id)) continue;
          seen.add(video.video_id);
          merged.push({ ...video, category: 'trending' });
        }
      } catch (error) {
        log(`trending fallback failed: ${(error as Error).message}`);
      }
    }
    if (merged.length) mergeVideos('trending', merged);
    const fromPool = categoryCacheFromPool('trending');
    if (fromPool.length) writeCache('trending', fromPool, 30);
    return fromPool;
  })();
  scraperJobs.set('trending', job);
  job.finally(() => scraperJobs.delete('trending'));
  return job;
}

export function refreshDramaCatalog(): Promise<unknown> {
  const existing = scraperJobs.get('dramabox');
  if (existing) return existing;
  const job = (async () => {
    const outFile = path.join(CACHE_DIR, '_dramabox_raw.json');
    try {
      await runScraper(['dramabox', '--locale', 'in', '--no-play', '--out', outFile], 600000);
    } catch (error) {
      log(`dramabox: ${(error as Error).message}`);
    }
    let result: unknown = null;
    try {
      result = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    } catch {
      result = null;
    }
    try {
      fs.unlinkSync(outFile);
    } catch {
      /* ignore */
    }
    const datas = result as { dramas?: unknown[] } | null;
    if (datas && Array.isArray(datas.dramas) && datas.dramas.length) {
      writeCache('dramabox_catalog', datas, 60);
      log(`dramabox: ${datas.dramas.length} dramas`);
      return datas;
    }
    log('dramabox: empty result');
    return null;
  })();
  scraperJobs.set('dramabox', job);
  job.finally(() => scraperJobs.delete('dramabox'));
  return job;
}

export async function refreshAllCaches(options: { activeOnly?: boolean } = {}): Promise<void> {
  if (isRefreshing) return;
  isRefreshing = true;
  const started = Date.now();
  try {
    const targets = options.activeOnly
      ? CATEGORIES.filter((category) => getActiveCategories().includes(category.id))
      : CATEGORIES;
    log(`refresh start (${options.activeOnly ? 'active' : 'all'}): ${targets.map((t) => t.id).join(', ') || 'none'}`);
    for (const category of targets) await refreshCategory(category.id);
    await refreshDramaCatalog();
    await refreshExternalDramas();
    await refreshTrending();
  } finally {
    isRefreshing = false;
    log(`refresh done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  }
}

export function ensureCategoryFresh(id: string): void {
  if (!poolSize(id)) refreshCategory(id);
  else if (isCacheExpired(readCacheEntry(`category_${id}`))) refreshCategory(id);
}

export function startScheduler(): void {
  refreshAllCaches().catch((error) => log('initial refresh failed:', (error as Error).message));
  cron.schedule('*/30 * * * *', () => {
    refreshAllCaches({ activeOnly: true }).catch(() => undefined);
  });
  cron.schedule('*/5 * * * *', () => {
    rotateEnrichment().catch(() => undefined);
  });
}

async function rotateEnrichment(): Promise<void> {
  const ids = CATEGORIES.map((category) => category.id).concat('trending');
  for (let i = 0; i < 3; i++) {
    const id = ids[enrichCursor++ % ids.length] as string;
    const done = await enrichPool(id, { max: 10, concurrency: 3 });
    if (done) log(`enrich ${id}: +${done}`);
  }
}
