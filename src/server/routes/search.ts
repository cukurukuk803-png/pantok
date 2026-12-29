import { Router } from 'express';
import { readCache, writeCache } from '../cache';
import { runScraper } from '../scraper';
import { applyMeta, enrichIds, readMeta } from '../pool';
import { videosForQuery } from '../tiktok/embed';
import { clampInt, log, md5 } from '../util';
import type { VideoItem } from '../types';

export const searchRouter = Router();

interface UserItem {
  profile?: string | null;
  name?: string | null;
  username?: string | null;
  verified?: string | null;
  private?: string | null;
  followers?: number | null;
  following?: number | null;
  likes?: number | null;
  videos?: number | null;
  bio?: string | null;
  profile_url?: string | null;
  user_id?: string | null;
}

interface SearchPayload {
  query: string;
  type: string;
  videos: VideoItem[] | null;
  users: UserItem[] | null;
  total: number;
}

searchRouter.get('/search', async (req, res) => {
  const query = String(req.query.q || '').trim();
  const type = ['videos', 'users', 'all'].includes(String(req.query.type)) ? String(req.query.type) : 'videos';
  const limit = clampInt(req.query.limit, 20, 1, 40);
  if (!query) {
    res.status(400).json({ error: 'missing_query' });
    return;
  }
  const cacheKey = `search_${md5(`${query.toLowerCase()}|${type}|${limit}`)}`;
  const cached = readCache<SearchPayload>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  const videoTask = type !== 'users'
    ? runScraper<{ results?: VideoItem[] }>(['tiktoksearch', query, '--limit', String(limit), '--json', '--pages', '5', '--timeout', '120'], 180000)
    : Promise.resolve(null);
  const userTask = type !== 'videos'
    ? runScraper<{ results?: UserItem[] }>(['ttstalk', query], 180000)
    : Promise.resolve(null);

  const [videoResult, userResult] = await Promise.allSettled([videoTask, userTask]);
  let videos: VideoItem[] | null = videoResult.status === 'fulfilled' && Array.isArray(videoResult.value?.results)
    ? (videoResult.value!.results as VideoItem[])
    : null;
  const users: UserItem[] | null = userResult.status === 'fulfilled' && Array.isArray(userResult.value?.results)
    ? (userResult.value!.results as UserItem[])
    : null;

  if (type !== 'users' && (!videos || !videos.length)) {
    try {
      const fallback = await videosForQuery(query, { concurrency: 5 });
      if (fallback.length) {
        videos = fallback;
        log(`search "${query}": ${fallback.length} videos (embed)`);
      }
    } catch (error) {
      log(`search fallback failed: ${(error as Error).message}`);
    }
  }

  if (type === 'videos' && videos === null && users === null) {
    const reason = videoResult.status === 'rejected' ? videoResult.reason : null;
    if (reason) log(`search rejected: ${reason.message}`);
    res.status(502).json({ error: 'search_failed', message: 'Pencarian gagal. Coba lagi beberapa saat lagi.' });
    return;
  }

  for (const video of (videos || []).slice(0, limit)) {
    applyMeta(video, readMeta(video.video_id));
  }

  const payload: SearchPayload = {
    query,
    type,
    videos: videos || (type === 'users' ? null : []),
    users: users || (type === 'videos' ? null : []),
    total: (videos?.length || 0) + (users?.length || 0),
  };
  writeCache(cacheKey, payload, 5);
  res.json(payload);
  enrichIds((videos || []).filter((video) => !video.title).slice(0, 8), { concurrency: 3 }).catch(() => undefined);
});
