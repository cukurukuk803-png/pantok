import { Router } from 'express';
import { queryArchive, collectorState } from '../archive';
import { clampInt, log } from '../util';

export const archiveRouter = Router();

archiveRouter.get('/archive', async (req, res) => {
  const page = clampInt(req.query.page, 1, 1, 5000);
  const limit = clampInt(req.query.limit, 24, 1, 60);
  try {
    const result = await queryArchive({
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      sort: typeof req.query.sort === 'string' ? req.query.sort : undefined,
      page,
      limit,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json(result);
  } catch (error) {
    log('archive query error:', (error as Error).message);
    res.status(500).json({ error: 'archive_failed', message: 'Gagal memuat arsip' });
  }
});

archiveRouter.get('/archive/status', (_req, res) => {
  const state = collectorState();
  res.json({
    runs: state.runs,
    last_run: state.last_run || null,
    last_result: state.last_result || null,
  });
});
