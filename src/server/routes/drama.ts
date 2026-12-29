import { Router } from 'express';
import { readDramaCatalog, type DramaSource } from '../dramas';
import { clampInt } from '../util';

export const dramaRouter = Router();

interface DramaCardOut {
  type: 'drama';
  drama_id: string;
  title: string;
  cover_url: string;
  description: string | null;
  genre: string | null;
  category_name: string | null;
  tags: string[];
  total_episodes: number | null;
  rating: number | string | null;
  drama_status: string | null;
  web_url: string | null;
  view_count: number | null;
  source?: string;
  source_label?: string;
  external?: boolean;
}

function catalog(): DramaSource[] {
  return readDramaCatalog();
}

function genreText(value: DramaSource['genre']): string | null {
  if (!value) return null;
  if (Array.isArray(value)) return value.filter(Boolean).join(', ');
  return String(value);
}

function toCard(drama: DramaSource): DramaCardOut {
  return {
    type: 'drama',
    drama_id: String(drama.drama_id),
    title: drama.title || 'Untitled',
    cover_url: drama.cover_url || drama.thumbnail_url || '',
    description: drama.description || null,
    genre: genreText(drama.genre),
    category_name: drama.category_name || null,
    tags: Array.isArray(drama.tags) ? drama.tags.filter((tag) => typeof tag === 'string').slice(0, 8) : [],
    total_episodes: drama.total_episodes ?? null,
    rating: drama.rating ?? null,
    drama_status: drama.drama_status || null,
    web_url: drama.web_url || null,
    view_count: (drama.view_count as number | null) ?? null,
    source: drama.source,
    source_label: drama.source_label,
    external: Boolean(drama.external),
  };
}

dramaRouter.get('/drama', (req, res) => {
  const limit = clampInt(req.query.limit, 24, 1, 120);
  const page = clampInt(req.query.page, 1, 1, 500);
  const category = String(req.query.category || '').trim().toLowerCase();
  const query = String(req.query.q || '').trim().toLowerCase();
  let dramas = catalog().filter((drama) => drama && drama.drama_id && (drama.cover_url || drama.thumbnail_url));
  if (category) {
    dramas = dramas.filter((drama) => {
      const name = String(drama.category_name || '').toLowerCase();
      const genre = String(genreText(drama.genre) || '').toLowerCase();
      return name === category || name.includes(category) || genre.includes(category);
    });
  }
  if (query) {
    dramas = dramas.filter((drama) => {
      const haystack = [drama.title, drama.description, drama.category_name, genreText(drama.genre), ...(drama.tags || [])]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }
  const total = dramas.length;
  const start = (page - 1) * limit;
  res.json({
    page,
    limit,
    total,
    has_more: start + limit < total,
    dramas: dramas.slice(start, start + limit).map(toCard),
  });
});

dramaRouter.get('/drama/categories', (_req, res) => {
  const counts = new Map<string, number>();
  const bump = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    counts.set(clean, (counts.get(clean) || 0) + 1);
  };
  const list = catalog();
  for (const drama of list) {
    for (const tag of Array.isArray(drama.tags) ? drama.tags : []) {
      if (typeof tag === 'string') bump(tag);
    }
    const genre = genreText(drama.genre);
    if (genre) genre.split(',').forEach(bump);
  }
  const categories = [...counts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 18);
  res.json({ categories, total: list.length });
});

dramaRouter.get('/drama/:dramaId/episodes', (req, res) => {
  const id = String(req.params.dramaId || '');
  const drama = catalog().find((item) => String(item.drama_id) === id);
  if (!drama) {
    res.status(404).json({ error: 'drama_not_found' });
    return;
  }
  res.json({
    drama_id: drama.drama_id,
    title: drama.title,
    cover_url: drama.cover_url || drama.thumbnail_url || null,
    description: drama.description || null,
    tags: Array.isArray(drama.tags) ? drama.tags.slice(0, 8) : [],
    total_episodes: drama.total_episodes ?? null,
    web_url: drama.web_url || null,
    episodes: Array.isArray(drama.episodes) ? drama.episodes : [],
  });
});
