import { execFile } from 'child_process';
import path from 'path';
import { CACHE_DIR, ROOT } from './config';
import { readCache, readJsonFile, writeCache, writeJsonFile } from './cache';
import { log, num } from './util';

export interface DramaSource {
  drama_id: string;
  title: string;
  cover_url?: string | null;
  thumbnail_url?: string | null;
  description?: string | null;
  genre?: string | string[] | null;
  category_name?: string | null;
  tags?: string[];
  total_episodes?: number | null;
  rating?: number | string | null;
  drama_status?: string | null;
  web_url?: string | null;
  view_count?: number | null;
  source?: string;
  source_label?: string;
  external?: boolean;
  last_seen_at?: number;
  episodes?: unknown[];
  [key: string]: unknown;
}

interface ExternalCache {
  updated_at: number;
  dramas: DramaSource[];
}

interface ExternalState {
  cursor: number;
  runs: number;
  last_run: number;
}

interface BundleResult {
  status?: boolean;
  total?: number;
  results?: unknown[];
  items?: unknown[];
  [key: string]: unknown;
}

const BUNDLE = path.join(ROOT, 'scrapers', 'izzxd-bundle.js');
const CACHE_KEY = 'external_drama_catalog';
const STATE_FILE = path.join(CACHE_DIR, '_external_drama_state.json');
const MAX_PER_SOURCE = 140;
const MAX_TOTAL = 420;
const CACHE_TTL_MINUTES = 30;
const REELSHORT_QUERIES = ['love', 'ceo', 'revenge', 'marriage', 'billionaire', 'pregnant'];

let running: Promise<{ added: number; total: number; sources: string[] }> | null = null;

function cleanText(value: unknown): string {
  return String(value || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function imageUrl(value: unknown): string {
  const url = cleanText(value);
  if (!url) return '';
  if (url.startsWith('//')) return `https:${url}`;
  if (/^https?:\/\//i.test(url)) return url;
  return '';
}

function titleKey(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/\(?\b(19|20)\d{2}\b\)?/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function countOf(value: unknown): number | null {
  const parsed = num(value);
  if (parsed === null || parsed <= 0) return null;
  return Math.round(parsed);
}

function parseLastJson(stdout: string): unknown {
  const text = String(stdout || '');
  const end = text.lastIndexOf('}');
  if (end < 0) return null;
  for (let i = text.lastIndexOf('{', end); i >= 0; i = text.lastIndexOf('{', i - 1)) {
    try {
      const parsed = JSON.parse(text.slice(i, end + 1));
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      /* keep scanning */
    }
  }
  return null;
}

function runBundle<T extends BundleResult>(args: string[], timeoutMs = 60000): Promise<T | null> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [BUNDLE, ...args],
      { cwd: ROOT, maxBuffer: 32 * 1024 * 1024, timeout: timeoutMs, killSignal: 'SIGKILL', env: { ...process.env } },
      (error, stdout, stderr) => {
        const parsed = parseLastJson(String(stdout || '')) as T | null;
        if (parsed) {
          if (error) log(`drama ${args[0]} exit ${error.code || 'signal'} (json returned)`);
          resolve(parsed);
          return;
        }
        const tail = String(stderr || '').trim().split('\n').slice(-3).join(' | ').slice(0, 300);
        log(`drama ${args[0]} failed: ${error ? error.message : 'no output'}${tail ? ` | ${tail}` : ''}`);
        resolve(null);
      }
    );
  });
}

function makeCard(input: {
  source: string;
  source_label: string;
  id: string;
  title: unknown;
  cover: unknown;
  description?: unknown;
  category?: unknown;
  tags?: unknown;
  total_episodes?: unknown;
  rating?: unknown;
  drama_status?: unknown;
  web_url: unknown;
  view_count?: unknown;
  now: number;
}): DramaSource | null {
  const title = cleanText(input.title);
  const cover = imageUrl(input.cover);
  const web = imageUrl(input.web_url);
  if (!title || !cover || !web) return null;
  const tags = Array.isArray(input.tags)
    ? [...new Set(input.tags.map(cleanText).filter(Boolean))]
    : [];
  return {
    drama_id: `${input.source}:${input.id}`,
    title,
    cover_url: cover,
    thumbnail_url: cover,
    description: cleanText(input.description) || null,
    genre: cleanText(input.category) || null,
    category_name: cleanText(input.category) || input.source_label,
    tags: [input.source_label, ...tags].slice(0, 8),
    total_episodes: countOf(input.total_episodes),
    rating: input.rating === null || input.rating === undefined || input.rating === '' ? null : (input.rating as number | string),
    drama_status: cleanText(input.drama_status) || null,
    web_url: web || null,
    view_count: countOf(input.view_count),
    source: input.source,
    source_label: input.source_label,
    external: true,
    last_seen_at: input.now,
  };
}

function fromOppaDrama(payload: BundleResult | null, now: number): DramaSource[] {
  const list = Array.isArray(payload?.results) ? payload!.results : [];
  const out: DramaSource[] = [];
  for (const raw of list) {
    const item = raw as Record<string, unknown>;
    const card = makeCard({
      source: 'oppadrama',
      source_label: 'OppaDrama',
      id: cleanText(item.slug) || cleanText(item.title),
      title: item.title,
      cover: item.thumbnail,
      category: item.type || 'Drama',
      tags: [item.type, item.status, item.episode].filter(Boolean),
      web_url: item.url,
      now,
    });
    if (card) out.push(card);
  }
  return out;
}

function fromReelShort(payload: BundleResult | null, now: number): DramaSource[] {
  const list = Array.isArray(payload?.results) ? payload!.results : [];
  const out: DramaSource[] = [];
  for (const raw of list) {
    const item = raw as Record<string, unknown>;
    const card = makeCard({
      source: 'reelshort',
      source_label: 'ReelShort',
      id: cleanText(item.book_id) || cleanText(item.title),
      title: item.title,
      cover: item.cover,
      description: item.description,
      category: 'Short Drama',
      tags: Array.isArray(item.tags) ? item.tags : [],
      total_episodes: item.total_episodes,
      web_url: item.movie_url,
      view_count: item.read_count,
      now,
    });
    if (card) out.push(card);
  }
  return out;
}

function fromDrakorId(payload: BundleResult | null, now: number, tag: string): DramaSource[] {
  const list = Array.isArray(payload?.items) ? payload!.items : [];
  const out: DramaSource[] = [];
  for (const raw of list) {
    const item = raw as Record<string, unknown>;
    const card = makeCard({
      source: 'drakorid',
      source_label: 'DrakorID',
      id: cleanText(item.slug) || cleanText(item.title),
      title: item.title,
      cover: item.poster,
      category: 'Drakor',
      tags: [tag],
      web_url: item.url,
      now,
    });
    if (card) out.push(card);
  }
  return out;
}

function fromDonghuaFilm(payload: BundleResult | null, now: number): DramaSource[] {
  const list = Array.isArray(payload?.results) ? payload!.results : [];
  const out: DramaSource[] = [];
  for (const raw of list) {
    const item = raw as Record<string, unknown>;
    const card = makeCard({
      source: 'donghuafilm',
      source_label: 'DonghuaFilm',
      id: cleanText(item.slug) || cleanText(item.id),
      title: item.title,
      cover: item.poster || item.cover,
      description: item.synopsis,
      category: 'Donghua',
      tags: Array.isArray(item.genres) ? item.genres : [],
      web_url: item.url,
      now,
    });
    if (card) out.push(card);
  }
  return out;
}

function dedupe(cards: DramaSource[]): DramaSource[] {
  const byId = new Map<string, DramaSource>();
  const byTitle = new Map<string, string>();
  for (const card of cards) {
    if (!card || !card.drama_id || !card.title) continue;
    const key = `${card.source || ''}:${titleKey(card.title)}`;
    const existingId = byTitle.get(key);
    if (existingId) {
      const existing = byId.get(existingId);
      if (existing) {
        if (!existing.description && card.description) existing.description = card.description;
        if (!existing.total_episodes && card.total_episodes) existing.total_episodes = card.total_episodes;
        if ((card.last_seen_at || 0) > (existing.last_seen_at || 0)) existing.last_seen_at = card.last_seen_at;
      }
      continue;
    }
    byTitle.set(key, card.drama_id);
    byId.set(card.drama_id, card);
  }
  return [...byId.values()];
}

function capBySource(cards: DramaSource[]): DramaSource[] {
  const groups = new Map<string, DramaSource[]>();
  for (const card of cards) {
    const source = card.source || 'other';
    const group = groups.get(source) || [];
    group.push(card);
    groups.set(source, group);
  }
  const out: DramaSource[] = [];
  for (const group of groups.values()) {
    group.sort((a, b) => (b.last_seen_at || 0) - (a.last_seen_at || 0));
    out.push(...group.slice(0, MAX_PER_SOURCE));
  }
  out.sort((a, b) => (b.last_seen_at || 0) - (a.last_seen_at || 0));
  return out.slice(0, MAX_TOTAL);
}

async function fetchExternal(): Promise<DramaSource[]> {
  const state = readJsonFile<ExternalState>(STATE_FILE, { cursor: 0, runs: 0, last_run: 0 });
  const now = Date.now();
  const query = REELSHORT_QUERIES[state.cursor % REELSHORT_QUERIES.length] as string;
  const page = 1 + Math.floor(state.cursor / REELSHORT_QUERIES.length) % 3;
  const [oppa, short, drakorTrending, drakorLatest, donghua] = await Promise.all([
    runBundle(['oppadrama', 'latest', '1'], 45000),
    runBundle(['reelshort', 'search', query, String(page)], 45000),
    runBundle(['drakorid', 'trending'], 45000),
    runBundle(['drakorid', 'list', '1'], 45000),
    runBundle(['donghuafilm', 'latest', '1'], 45000),
  ]);
  state.cursor = (state.cursor + 1) % (REELSHORT_QUERIES.length * 3);
  state.runs += 1;
  state.last_run = now;
  writeJsonFile(STATE_FILE, state);
  log(`drama external reelshort=${query}/${page} oppa=${oppa?.total || 0} drakor=${(drakorTrending?.total || 0) + (drakorLatest?.total || 0)} donghua=${donghua?.totalItems || 0}`);
  return [
    ...fromOppaDrama(oppa, now),
    ...fromReelShort(short, now),
    ...fromDrakorId(drakorTrending, now, 'Trending'),
    ...fromDrakorId(drakorLatest, now, 'Terbaru'),
    ...fromDonghuaFilm(donghua, now),
  ];
}

export function readDramaCatalog(): DramaSource[] {
  const base = readCache<{ dramas?: DramaSource[] }>('dramabox_catalog', { allowStale: true })?.dramas || [];
  const external = readCache<ExternalCache>(CACHE_KEY, { allowStale: true })?.dramas || [];
  const seen = new Set<string>();
  const out: DramaSource[] = [];
  for (const card of base) {
    if (!card || !card.drama_id || seen.has(String(card.drama_id))) continue;
    seen.add(String(card.drama_id));
    out.push(card);
  }
  for (const card of external) {
    if (!card || !card.drama_id || seen.has(String(card.drama_id))) continue;
    if (!card.cover_url && !card.thumbnail_url) continue;
    seen.add(String(card.drama_id));
    out.push(card);
  }
  return out;
}

export function externalDramaCount(): number {
  return readCache<ExternalCache>(CACHE_KEY, { allowStale: true })?.dramas?.length || 0;
}

export function refreshExternalDramas(): Promise<{ added: number; total: number; sources: string[] }> {
  if (running) return running;
  running = (async () => {
    const previous = readCache<ExternalCache>(CACHE_KEY, { allowStale: true })?.dramas || [];
    const fresh = await fetchExternal();
    const merged = dedupe([...fresh, ...previous]);
    const capped = capBySource(merged);
    const sources = [...new Set(capped.map((card) => card.source || 'other'))];
    writeCache(CACHE_KEY, { updated_at: Date.now(), dramas: capped } satisfies ExternalCache, CACHE_TTL_MINUTES);
    const previousIds = new Set(previous.map((card) => card.drama_id));
    const added = capped.filter((card) => !previousIds.has(card.drama_id)).length;
    log(`drama external catalog: ${capped.length} cards (+${added}) sources=${sources.join(',')}`);
    return { added, total: capped.length, sources };
  })()
    .catch((error) => {
      log(`drama external refresh failed: ${(error as Error).message}`);
      return { added: 0, total: externalDramaCount(), sources: [] };
    })
    .finally(() => {
      running = null;
    });
  return running;
}
