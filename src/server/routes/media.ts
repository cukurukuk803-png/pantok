import { Router } from 'express';
import { readCache, writeCache } from '../cache';
import { runScraper } from '../scraper';
import { normalizeProxyContent, resolveViaProxy } from '../download';
import { md5, log } from '../util';
import { assertPublicHttpUrl } from '../net';

export const mediaRouter = Router();

interface ScraperContent {
  platform?: string | null;
  media?: unknown[];
  [key: string]: unknown;
}

interface ScraperOutput {
  status?: string;
  error?: { code?: string | number | null; message?: string | null } | null;
  content?: ScraperContent | null;
  query?: { detected_platform_client?: string | null } | null;
}

mediaRouter.get('/download', async (req, res) => {
  const url = String(req.query.url || '').trim();
  if (!url) {
    res.status(400).json({ error: 'missing_url' });
    return;
  }
  try {
    await assertPublicHttpUrl(url);
  } catch {
    res.status(400).json({ error: 'invalid_url', message: 'URL tidak valid atau tidak diizinkan' });
    return;
  }
  const cacheKey = `download_${md5(url)}`;
  const cached = readCache(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }
  try {
    const result = await runScraper<ScraperOutput>(['getdl', url, '--no-site', '--timeout', '60000'], 100000);
    if (result.status === 'error' || !result.content) {
      try {
        const content = await resolveViaProxy(url);
        writeCache(cacheKey, content, 10);
        res.json(content);
        return;
      } catch (proxyError) {
        log(`download proxy fallback failed: ${(proxyError as Error).message}`);
      }
      const platform = String(result.query?.detected_platform_client || result.content?.platform || '').toLowerCase();
      const code = String(result.error?.code || '');
      const upstream502 = code.includes('502');
      const friendly = upstream502 && (platform === 'tiktok' || platform === 'instagram')
        ? 'Server unduhan sedang bermasalah untuk platform ini, coba lagi nanti'
        : result.error?.message || 'Gagal resolve media, coba lagi dalam beberapa saat';
      res.status(502).json({ error: upstream502 ? 'upstream_502' : 'download_failed', message: friendly, platform: platform || null });
      return;
    }
    writeCache(cacheKey, result.content, 10);
    res.json(result.content);
  } catch (error) {
    try {
      const content = await resolveViaProxy(url);
      writeCache(cacheKey, content, 10);
      res.json(content);
    } catch (proxyError) {
      log(`download failed: ${(error as Error).message} | proxy: ${(proxyError as Error).message}`);
      res.status(502).json({ error: 'download_failed', message: 'Gagal resolve media, coba lagi dalam beberapa saat' });
    }
  }
});

mediaRouter.get('/stickers', async (req, res) => {
  const url = String(req.query.url || '').trim();
  if (!url) {
    res.status(400).json({ error: 'missing_url' });
    return;
  }
  try {
    await assertPublicHttpUrl(url);
  } catch {
    res.status(400).json({ error: 'invalid_url', message: 'URL tidak valid atau tidak diizinkan' });
    return;
  }
  const cacheKey = `stickers_${md5(url)}`;
  const cached = readCache(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }
  try {
    const result = await runScraper<{
      video?: unknown;
      statistics?: unknown;
      stickers?: unknown[];
      scrape?: { status?: string };
    }>(['stiker', url, '--limit', '20', '--delay', '220'], 240000);
    const payload = {
      video: result.video || null,
      statistics: result.statistics || null,
      stickers: Array.isArray(result.stickers) ? result.stickers : [],
    };
    if (result.scrape?.status === 'completed') writeCache(cacheKey, payload, 60);
    res.json(payload);
  } catch (error) {
    log(`stickers failed: ${(error as Error).message}`);
    res.status(502).json({ error: 'stickers_failed', message: 'Gagal mengambil stiker' });
  }
});

export { normalizeProxyContent };
