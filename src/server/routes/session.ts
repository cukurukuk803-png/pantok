import { Router } from 'express';
import crypto from 'crypto';
import { CATEGORIES, CATEGORY_IDS } from '../config';
import { readSessionFile, writeSession } from '../cache';
import { markActiveCategories } from '../scheduler';
import type { Session } from '../types';
import { sanitizeVideo } from '../library';

export const sessionRouter = Router();

function uuidv4(): string {
  return crypto.randomUUID();
}

export function readSession(req: import('express').Request): Session | null {
  const header = req.headers.cookie || '';
  const parts = header.split(';');
  let sid: string | null = null;
  for (const part of parts) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === 'pantok_sid') {
      try { sid = decodeURIComponent(part.slice(index + 1).trim()); } catch { return null; }
      break;
    }
  }
  if (!sid) return null;
  return readSessionFile(sid);
}

sessionRouter.get('/categories', (_req, res) => {
  res.json({ categories: CATEGORIES });
});

sessionRouter.post('/user/session', (req, res) => {
  const body = req.body as { categories?: unknown } | undefined;
  const categories = Array.isArray(body?.categories) ? body!.categories : [];
  const valid = [...new Set(categories.filter((id): id is string => typeof id === 'string' && CATEGORY_IDS.has(id)))];
  if (valid.length < 3) {
    res.status(400).json({ error: 'min_3_categories', message: 'Pilih minimal 3 kategori' });
    return;
  }
  const session: Session = {
    session_id: uuidv4(),
    categories: valid,
    created_at: new Date().toISOString(),
    events: [],
    seen_ids: [],
    saved_ids: [],
  };
  writeSession(session);
  markActiveCategories(valid);
  const securePart = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `pantok_sid=${session.session_id}; HttpOnly; Path=/; Max-Age=2592000; SameSite=Lax${securePart}`);
  res.json({ session_id: session.session_id, categories: session.categories, created_at: session.created_at });
});

sessionRouter.put('/user/session/categories', (req, res) => {
  const session = readSession(req);
  if (!session) {
    res.status(404).json({ error: 'no_session' });
    return;
  }
  const body = req.body as { categories?: unknown } | undefined;
  const categories = Array.isArray(body?.categories) ? body!.categories : [];
  const valid = [...new Set(categories.filter((id): id is string => typeof id === 'string' && CATEGORY_IDS.has(id)))];
  if (valid.length < 3) {
    res.status(400).json({ error: 'min_3_categories', message: 'Pilih minimal 3 kategori' });
    return;
  }
  session.categories = valid;
  writeSession(session);
  markActiveCategories(valid);
  res.json({ ok: true, categories: session.categories });
});

sessionRouter.get('/user/session', (req, res) => {
  const session = readSession(req);
  if (!session) {
    res.status(404).json({ error: 'no_session' });
    return;
  }
  res.json({
    session_id: session.session_id,
    categories: session.categories,
    created_at: session.created_at,
    saved_ids: session.saved_ids || [],
    saved_items: session.saved_items || [],
    seen_count: (session.seen_ids || []).length,
  });
});

sessionRouter.post('/user/session/saved', (req, res) => {
  const session = readSession(req);
  if (!session) {
    res.status(404).json({ error: 'no_session' });
    return;
  }
  const body = req.body as { video_id?: unknown; saved?: unknown; video?: unknown } | undefined;
  const videoId = typeof body?.video_id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(body.video_id) ? body.video_id : '';
  if (!videoId || (body?.saved !== undefined && typeof body.saved !== 'boolean')) {
    res.status(400).json({ error: 'missing_video_id' });
    return;
  }
  const saved = new Set(session.saved_ids || []);
  if (body?.saved === false) saved.delete(videoId);
  else saved.add(videoId);
  session.saved_ids = [...saved].slice(-1000);
  const metadata = new Map((session.saved_items || []).map((item) => [item.video_id, item]));
  if (body?.saved !== false) {
    const video = sanitizeVideo(body?.video, videoId);
    if (video) metadata.set(videoId, video);
  }
  session.saved_items = session.saved_ids.map((id) => metadata.get(id)).filter((item): item is NonNullable<typeof item> => Boolean(item));
  writeSession(session);
  res.json({ ok: true, saved_ids: session.saved_ids });
});
