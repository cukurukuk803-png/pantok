import { Router } from 'express';
import { writeSession } from '../cache';
import { affinityFromSession, sanitizeEvent } from '../personalization';
import { readSession } from './session';

export const eventsRouter = Router();

eventsRouter.post('/events', (req, res) => {
  const session = readSession(req);
  if (!session) {
    res.json({ ok: true, stored: 0 });
    return;
  }
  const body = req.body as { events?: unknown[] } | undefined;
  const incoming = Array.isArray(body?.events) ? body!.events.slice(0, 60) : [];
  session.events = Array.isArray(session.events) ? session.events : [];
  session.seen_ids = Array.isArray(session.seen_ids) ? session.seen_ids : [];
  const seen = new Set(session.seen_ids);
  let stored = 0;
  for (const raw of incoming) {
    const event = sanitizeEvent(raw);
    if (!event) continue;
    session.events.push(event);
    if (!seen.has(event.video_id)) {
      seen.add(event.video_id);
      session.seen_ids.push(event.video_id);
    }
    stored++;
  }
  if (session.events.length > 1200) session.events = session.events.slice(-1200);
  if (session.seen_ids.length > 5000) session.seen_ids = session.seen_ids.slice(-5000);
  writeSession(session);
  res.json({ ok: true, stored, affinity: affinityFromSession(session).categories });
});

eventsRouter.post('/events/clear', (req, res) => {
  const session = readSession(req);
  if (!session) {
    res.status(404).json({ error: 'no_session' });
    return;
  }
  session.events = [];
  session.seen_ids = [];
  writeSession(session);
  res.json({ ok: true });
});

eventsRouter.get('/stats', (_req, res) => {
  res.json({ uptime: process.uptime(), memory: process.memoryUsage().rss, timestamp: new Date().toISOString() });
});
