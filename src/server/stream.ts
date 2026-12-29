import type { Request, Response } from 'express';
import { Readable } from 'stream';
import { assertPublicHttpUrl } from './net';
import { verifySessionToken } from './security';
import { log } from './util';

const UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const FORWARD_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag'];

function pickHeaders(upstream: globalThis.Response, res: Response): void {
  for (const name of FORWARD_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) res.setHeader(name, value);
  }
  if (!upstream.headers.get('content-type')) res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Cache-Control', 'private, max-age=600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

export async function streamHandler(req: Request, res: Response): Promise<void> {
  const token = req.query.t;
  if (!verifySessionToken(token, req)) {
    res.status(401).json({ error: 'invalid_session' });
    return;
  }
  const raw = String(req.query.u || '');
  let current: URL;
  try {
    current = await assertPublicHttpUrl(raw);
  } catch {
    res.status(400).json({ error: 'invalid_url' });
    return;
  }
  if (req.method === 'HEAD') {
    res.status(200).end();
    return;
  }

  const range = String(req.headers.range || '');
  const headers: Record<string, string> = {
    'user-agent': UA,
    referer: 'https://www.tiktok.com/',
    accept: '*/*',
  };
  if (range) headers.range = range;

  try {
    let upstream: globalThis.Response | null = null;
    for (let hop = 0; hop < 4; hop++) {
      upstream = await fetch(current, { headers, redirect: 'manual', signal: AbortSignal.timeout(20000) });
      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get('location');
        if (!location) break;
        try {
          current = await assertPublicHttpUrl(new URL(location, current).toString());
        } catch {
          break;
        }
        continue;
      }
      break;
    }
    if (!upstream) {
      res.status(502).json({ error: 'upstream_unavailable' });
      return;
    }
    if (!upstream.ok && upstream.status !== 206) {
      res.status(upstream.status === 416 ? 416 : 502).json({ error: 'upstream_error', status: upstream.status });
      return;
    }
    res.status(upstream.status === 206 ? 206 : 200);
    pickHeaders(upstream, res);
    if (!upstream.body) {
      res.end();
      return;
    }
    const body = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
    body.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.destroy();
    });
    req.on('close', () => body.destroy());
    body.pipe(res);
  } catch (error) {
    log('stream failed:', (error as Error).message);
    if (!res.headersSent) res.status(502).json({ error: 'stream_failed' });
    else res.destroy();
  }
}
