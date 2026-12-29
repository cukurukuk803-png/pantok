import express from 'express';
import compression from 'compression';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import path from 'path';
import { ADMIN_KEY, ALLOWED_ORIGINS, OUTPUT_DIR, WEB_DIR } from './config';
import { handshakeLimiter, issueSessionToken, sessionGuard } from './security';
import { sessionRouter } from './routes/session';
import { feedRouter } from './routes/feed';
import { searchRouter } from './routes/search';
import { mediaRouter } from './routes/media';
import { profileRouter } from './routes/profile';
import { commentsRouter } from './routes/comments';
import { dramaRouter } from './routes/drama';
import { eventsRouter } from './routes/events';
import { archiveRouter } from './routes/archive';
import { streamHandler } from './stream';
import { runCollection } from './archive';
import { externalDramaCount } from './dramas';
import { log } from './util';

const IS_PROD = process.env.NODE_ENV === 'production';

export function createApp(): express.Express {
  const app = express();
  app.set('trust proxy', Number(process.env.PANTOK_TRUST_PROXY) || false);
  app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy: { directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'", 'https://cdn.jsdelivr.net', 'https://unpkg.com'],
      styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'https:', 'http:', 'data:', 'blob:'],
      mediaSrc: ["'self'", 'https:', 'http:', 'blob:'], connectSrc: ["'self'", 'https:', 'http:'],
      fontSrc: ["'self'"], workerSrc: ["'self'", 'blob:'], objectSrc: ["'none'"],
      baseUri: ["'self'"], frameAncestors: ["'none'"], upgradeInsecureRequests: null,
    } },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    referrerPolicy: { policy: 'no-referrer' },
  }));
  app.use(cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (!ALLOWED_ORIGINS.length) return callback(null, false);
      return callback(null, ALLOWED_ORIGINS.includes(origin));
    },
    allowedHeaders: ['Content-Type', 'x-session', 'x-pantok-session'],
    exposedHeaders: ['x-session-ttl'],
    maxAge: 86400,
  }));
  app.use(compression({ threshold: 1024 }));
  app.use(express.json({ limit: '256kb' }));
  if (process.env.NODE_ENV !== 'test') app.use(morgan(':method :url :status :response-time ms', { skip: (req) => req.path === '/api/stream' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', version: '3.0.0', uptime: process.uptime(), external_dramas: externalDramaCount(), timestamp: new Date().toISOString() });
  });
  app.get('/api/handshake', handshakeLimiter, (req, res) => {
    const { token, payload } = issueSessionToken(req);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ token, issued_at: payload.iat, expires_at: payload.exp });
  });

  app.post('/api/collect', (req, res) => {
    const key = String(req.headers['x-admin-key'] || '').trim();
    if (!key || key !== ADMIN_KEY) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    res.status(202).json({ ok: true, accepted: true });
    setImmediate(() => {
      runCollection().catch((error) => log('collector error:', (error as Error).message));
    });
  });

  app.get('/api/stream', (req, res) => {
    void streamHandler(req, res);
  });

  app.use(sessionGuard);
  app.use('/api', sessionRouter);
  app.use('/api', feedRouter);
  app.use('/api', searchRouter);
  app.use('/api', mediaRouter);
  app.use('/api', profileRouter);
  app.use('/api', commentsRouter);
  app.use('/api', dramaRouter);
  app.use('/api', eventsRouter);
  app.use('/api', archiveRouter);

  app.use('/api', (_req, res) => res.status(404).json({ error: 'not_found' }));

  app.use('/output', express.static(OUTPUT_DIR, { fallthrough: true, maxAge: '1h' }));
  app.use(express.static(WEB_DIR, {
    index: false,
    maxAge: '7d',
    setHeaders(res, filePath) {
      if (filePath.endsWith('/sw.js')) { res.setHeader('Cache-Control', 'no-cache'); return; }
      if (/\.(js|css|woff2?|png|jpe?g|webp|svg|ico)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
      }
    },
  }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/output/')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(WEB_DIR, 'index.html'));
  });

  app.use((error: Error & { status?: number; statusCode?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (res.headersSent) return;
    const status = error.status || error.statusCode || 500;
    if (status === 413) {
      res.status(413).json({ error: 'payload_too_large' });
      return;
    }
    if (status === 400) {
      res.status(400).json({ error: 'bad_request' });
      return;
    }
    log('unhandled error:', error.message);
    res.status(500).json({ error: 'internal_error' });
  });

  return app;
}
