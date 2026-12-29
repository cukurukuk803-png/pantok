import { Router } from 'express';
import { readCache, writeCache } from '../cache';
import { runScraper } from '../scraper';
import { fetchUserProfile } from '../tiktok/web';
import { log } from '../util';
import type { ProfileResult } from '../types';

export const profileRouter = Router();

interface StalkAccount {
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
}

interface StalkOutput {
  status?: string;
  results?: StalkAccount[];
  message?: string;
}

interface TikipOutput {
  status?: string;
  profile?: {
    region?: { estimatedCurrentRegion?: { code?: string | null; name?: string | null; available?: boolean } };
    createdAt?: { display?: string | null; iso?: string | null; available?: boolean };
  };
  derived?: { engagementRateFormatted?: string | null; avgLikesPerVideo?: number | null };
}

profileRouter.get('/profile', async (req, res) => {
  const username = String(req.query.username || '').trim().replace(/^@+/, '');
  if (!username) {
    res.status(400).json({ error: 'missing_username' });
    return;
  }
  const cacheKey = `profile_${username.toLowerCase()}`;
  const cached = readCache<ProfileResult>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  const [stalkResult, tikipResult] = await Promise.allSettled([
    runScraper<StalkOutput>(['ttstalk', `@${username}`], 180000),
    runScraper<TikipOutput>(['tikip', `@${username}`, '--timeout', '90000'], 120000),
  ]);

  let account: StalkAccount | null = null;
  if (stalkResult.status === 'fulfilled' && stalkResult.value?.status === 'sukses') {
    account = stalkResult.value.results?.[0] || null;
  }
  let web: Awaited<ReturnType<typeof fetchUserProfile>> | null = null;
  if (!account) {
    try {
      web = await fetchUserProfile(username);
    } catch (error) {
      log(`profile fallback failed: ${(error as Error).message}`);
    }
  }
  if (!account && !web) {
    const reason = stalkResult.status === 'rejected' ? stalkResult.reason.message : stalkResult.value?.message || 'Profil tidak ditemukan';
    res.status(502).json({ error: 'profile_failed', message: reason });
    return;
  }

  const tikip = tikipResult.status === 'fulfilled' ? tikipResult.value : null;
  let analytics: ProfileResult['analytics'] = null;
  if (tikip && tikip.status !== 'error' && tikip.profile) {
    const region = tikip.profile.region?.estimatedCurrentRegion;
    analytics = {
      engagementRate: tikip.derived?.engagementRateFormatted ?? null,
      avgLikesPerVideo: tikip.derived?.avgLikesPerVideo ?? null,
      region: region?.available ? region.name || region.code || null : null,
      createdAt: tikip.profile.createdAt?.available ? tikip.profile.createdAt.display || tikip.profile.createdAt.iso || null : null,
    };
  }

  const payload: ProfileResult = {
    username: account?.username || web?.username || `@${username}`,
    nickname: account?.name || web?.nickname || null,
    avatar: account?.profile || web?.avatar || null,
    verified: account?.verified === 'Ya' || Boolean(web?.verified),
    private: account?.private === 'Ya' || Boolean(web?.private),
    bio: account?.bio || web?.bio || null,
    followers: account?.followers ?? web?.followers ?? null,
    following: account?.following ?? web?.following ?? null,
    likes: account?.likes ?? web?.likes ?? null,
    videos: account?.videos ?? web?.videos ?? null,
    profile_url: account?.profile_url || web?.profile_url || `https://www.tiktok.com/@${username}`,
    analytics,
  };
  if (!analytics) payload.warning = 'analytics_unavailable';
  writeCache(cacheKey, payload, 10);
  res.json(payload);
});
