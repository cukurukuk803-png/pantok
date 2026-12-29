import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { Category } from './types';

export const ROOT = path.resolve(__dirname, '..', '..');
export const PORT = Number(process.env.PORT) || 3000;
export const SCRAPER = path.join(ROOT, 'scrapers', 'pantok-scrapers.js');
export const DATA_DIR = process.env.PANTOK_DATA_DIR ? path.resolve(process.env.PANTOK_DATA_DIR) : path.join(ROOT, 'data');
export const CACHE_DIR = path.join(DATA_DIR, 'cache');
export const SESSION_DIR = path.join(DATA_DIR, 'sessions');
export const META_DIR = path.join(DATA_DIR, 'meta');
export const OUTPUT_DIR = path.join(ROOT, 'output');
export const WEB_DIR = path.join(ROOT, 'public');
export const MAX_BUFFER = 50 * 1024 * 1024;

export const PROXY_BASE = process.env.PANTOK_PROXY || 'https://dark-mouse-4f60.cukurukuk803.workers.dev/?url=';
export const GETDL_API = 'https://www.getdl.space/api/download';

for (const dir of [DATA_DIR, CACHE_DIR, SESSION_DIR, META_DIR, OUTPUT_DIR, WEB_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

export const CATEGORIES: Category[] = [
  { id: 'gaming', label: 'Gaming', icon: '[G]', query: 'gaming tiktok viral' },
  { id: 'cooking', label: 'Memasak', icon: '[C]', query: 'masak resep makanan' },
  { id: 'music', label: 'Musik', icon: '[M]', query: 'musik lagu viral tiktok' },
  { id: 'comedy', label: 'Komedi', icon: '[K]', query: 'komedi lucu indonesia' },
  { id: 'dance', label: 'Dance', icon: '[D]', query: 'dance challenge tiktok' },
  { id: 'sports', label: 'Olahraga', icon: '[O]', query: 'olahraga fitness gym' },
  { id: 'education', label: 'Edukasi', icon: '[E]', query: 'edukasi belajar tips' },
  { id: 'fashion', label: 'Fashion', icon: '[F]', query: 'fashion outfit ootd' },
  { id: 'travel', label: 'Travel', icon: '[T]', query: 'travel wisata liburan' },
  { id: 'anime', label: 'Anime', icon: '[A]', query: 'anime cosplay weeb' },
  { id: 'beauty', label: 'Beauty', icon: '[B]', query: 'beauty skincare makeup' },
  { id: 'animals', label: 'Hewan', icon: '[H]', query: 'kucing anjing hewan lucu' },
  { id: 'tech', label: 'Teknologi', icon: '[X]', query: 'teknologi gadget review' },
  { id: 'automotive', label: 'Otomotif', icon: '[V]', query: 'otomotif motor mobil' },
  { id: 'diy', label: 'DIY', icon: '[Y]', query: 'diy kerajinan tutorial' },
  { id: 'parenting', label: 'Parenting', icon: '[P]', query: 'parenting anak keluarga' },
  { id: 'news', label: 'Berita', icon: '[N]', query: 'berita terkini indonesia' },
  { id: 'art', label: 'Seni', icon: '[R]', query: 'seni lukis menggambar' },
  { id: 'photography', label: 'Fotografi', icon: '[Q]', query: 'fotografi kamera tips' },
  { id: 'movies', label: 'Film', icon: '[Z]', query: 'film movie review' },
];

export const CATEGORY_IDS = new Set(CATEGORIES.map((category) => category.id));
export const TRENDING_QUERIES = ['trending tiktok viral', 'fyp indonesia viral', 'foryou trending today'];

export const SECRET = (() => {
  if (process.env.PANTOK_SECRET) return process.env.PANTOK_SECRET;
  const file = path.join(DATA_DIR, '.secret');
  try {
    const existing = fs.readFileSync(file, 'utf8').trim();
    if (existing.length >= 32) return existing;
  } catch {
    /* generate */
  }
  const secret = crypto.randomBytes(48).toString('hex');
  try {
    fs.writeFileSync(file, secret, { mode: 0o600 });
  } catch {
    /* ignore */
  }
  return secret;
})();

export const ADMIN_KEY = (() => {
  if (process.env.PANTOK_ADMIN) return process.env.PANTOK_ADMIN;
  const file = path.join(DATA_DIR, '.admin');
  try {
    const existing = fs.readFileSync(file, 'utf8').trim();
    if (existing.length >= 16) return existing;
  } catch {
    /* generate */
  }
  const key = crypto.randomBytes(24).toString('hex');
  try {
    fs.writeFileSync(file, key, { mode: 0o600 });
  } catch {
    /* ignore */
  }
  return key;
})();

export const ALLOWED_ORIGINS = String(process.env.PANTOK_ORIGINS || '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);
