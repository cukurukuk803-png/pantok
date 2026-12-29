import fs from 'fs';
import path from 'path';
import { CACHE_DIR } from '../config';
import { decodeEntities, parseCount, runPool, slugify } from '../util';
import type { VideoItem } from '../types';

const EMBED_BASE = 'https://www.tiktok.com/embed/tag/';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const HTML_CACHE_TTL = 20 * 60 * 1000;

export const TAG_MAP: Record<string, string[]> = {
  gaming: ['gamingindonesia', 'mobilelegends', 'mlbb', 'gaminglife', 'valorant', 'pubgmobile', 'freefireindonesia', 'minecraft', 'roblox', 'gta', 'dota2', 'cs2', 'fortnite', 'esports', 'gamer', 'gamermobile', 'gameplay', 'gamingviral', 'mlbbindonesia', 'pubgindonesia'],
  cooking: ['resepmasakan', 'masakan', 'masak', 'resepmakanan', 'kuliner', 'makanan', 'cemilan', 'dessert', 'baking', 'kue', 'resepkue', 'masakanrumahan', 'kulinerindonesia', 'mukbang', 'streetfood', 'foodie', 'resepsimple', 'iddailyfood', 'masakanku', 'menumasakan'],
  music: ['musik', 'musikviral', 'laguviral', 'laguindonesia', 'coverlagu', 'dj', 'remix', 'musikcover', 'lagubarat', 'laguhits', 'kpop', 'dangdut', 'akustik', 'musikindonesia', 'fypmusik', 'songcover', 'karaoke', 'liriklagu'],
  comedy: ['komedi', 'lucu', 'memes', 'meme', 'dagelan', 'lawak', 'komediindonesia', 'humor', 'receh', 'standupcomedy', 'prank', 'funny', 'ngakak', 'komedian', 'sketsa', 'jokes'],
  dance: ['dancechallenge', 'dance', 'tiktokdance', 'joget', 'dancecover', 'danceindonesia', 'kpopdance', 'danceviral', 'choreography', 'jogetviral', 'dancelife', 'dancemoves', 'dancevideo', 'jogetdangdut'],
  sports: ['olahraga', 'workout', 'gymlife', 'futsal', 'bola', 'badminton', 'running', 'football', 'gym', 'fitnessindonesia', 'sepakbola', 'olahragaindonesia', 'basket', 'motogp', 'voli', 'training'],
  education: ['edukasi', 'belajar', 'tipsbelajar', 'sains', 'matematika', 'bahasainggris', 'edukasiindonesia', 'faktaunik', 'pengetahuan', 'tipsandtricks', 'sejarah', 'teknologi', 'coding', 'produktif', 'studytips', 'didyouknow'],
  fashion: ['ootdindonesia', 'fashionstyle', 'outfitideas', 'thrift', 'streetwear', 'fashionindonesia', 'ootd', 'outfit', 'hijabstyle', 'mixandmatch', 'fashionhacks', 'lookbook', 'styleinspo', 'outfitoftheday', 'fashionviral'],
  travel: ['wisata', 'jalanjalan', 'liburan', 'wisataindonesia', 'healing', 'pantai', 'gunung', 'traveling', 'travelling', 'exploreindonesia', 'wonderfulindonesia', 'travelvlog', 'backpacker', 'citywalk', 'hiddengems', 'travelindonesia', 'liburanmurah'],
  anime: ['animeindonesia', 'wibu', 'naruto', 'onepiece', 'jujutsukaisen', 'demonslayer', 'animeedit', 'animelover', 'otaku', 'animerecommendation', 'manga', 'waifu', 'animeviral', 'shingeki', 'animefacts', 'animeart'],
  beauty: ['beauty', 'makeup', 'skincareindonesia', 'glowuptips', 'skincare', 'makeuptutorial', 'beautyindonesia', 'glowup', 'makeupindonesia', 'beautytips', 'skincareroutine', 'reviewskincare', 'beautyviral', 'makeuplook', 'grwm'],
  animals: ['kucing', 'hewanlucu', 'anjing', 'kucinglucu', 'petlovers', 'catlovers', 'dogsoftiktok', 'hewan', 'cutepets', 'kucingindonesia', 'pets', 'animals', 'kucingoren', 'dogsofinstagram', 'puppy', 'catsoftiktok'],
  tech: ['teknologi', 'gadget', 'reviewhp', 'teknologiindonesia', 'smartphone', 'android', 'iphone', 'laptop', 'ai', 'coding', 'tipsandroid', 'unboxing', 'techreview'],
  automotive: ['otomotif', 'motor', 'mobil', 'otomotifindonesia', 'modifikasi', 'reviewmotor', 'reviewmobil', 'balap', 'motogp', 'automotive', 'bengkel', 'carsofinstagram', 'motorindonesia'],
  diy: ['diy', 'kerajinan', 'tutorialdiy', 'diyindonesia', 'handmade', 'craft', 'diycrafts', 'lifehacks', 'kerajinantangan', 'doityourself', 'creative', 'diyideas'],
  parenting: ['parenting', 'anak', 'keluarga', 'parentingindonesia', 'momlife', 'dadlife', 'ibudananak', 'tipsanak', 'balita', 'parentingtips', 'familygoals', 'bumil'],
  news: ['berita', 'beritaterkini', 'newsupdate', 'beritaindonesia', 'infoterkini', 'viralnews', 'breakingnews', 'beritahariini', 'kabar', 'update'],
  art: ['seni', 'lukis', 'menggambar', 'senirupa', 'artindonesia', 'drawing', 'sketching', 'painting', 'artist', 'illustration', 'digitalart', 'artwork', 'melukis'],
  photography: ['fotografi', 'kamera', 'photography', 'fotografiindonesia', 'photographytips', 'fotokeren', 'camera', 'lightroom', 'editingfoto', 'photoshoot', 'streetphotography'],
  movies: ['film', 'movie', 'reviewfilm', 'filmindonesia', 'moviereview', 'series', 'filmrecommendation', 'nontonfilm', 'drakor', 'netflix', 'movietok', 'filmbioskop'],
  trending: ['fyp', 'viral', 'trending', 'fypindonesia', 'foryou', 'foryoupage', 'viralindonesia', 'trendingindonesia', 'fypviral', 'explore', 'recommendation'],
};

export function parseTagPage(html: string, tag: string): VideoItem[] {
  const videos: VideoItem[] = [];
  const seen = new Set<string>();
  const blocks = String(html).split('common-videoList-VideoContainer').slice(1);
  for (const block of blocks) {
    const link = block.match(/href="(https:\/\/www\.tiktok\.com\/@([^/"]+)\/video\/(\d+))/);
    if (!link) continue;
    const videoId = link[3] as string;
    if (seen.has(videoId)) continue;
    const videoTag = block.match(/<video[^>]*>/);
    if (!videoTag) continue;
    const srcMatch = videoTag[0].match(/src="([^"]+)"/);
    const posterMatch = videoTag[0].match(/poster="([^"]+)"/);
    if (!srcMatch) continue;
    const countMatch = block.match(/common-Video-Count"[^>]*>([^<]+)</);
    seen.add(videoId);
    videos.push({
      video_id: videoId,
      title: null,
      video_url: `https://www.tiktok.com/@${link[2]}/video/${videoId}`,
      author: link[2] || null,
      author_url: `https://www.tiktok.com/@${link[2]}`,
      cover: posterMatch ? decodeEntities(posterMatch[1] as string) : null,
      play_url: decodeEntities(srcMatch[1] as string),
      play_count: parseCount(countMatch ? (countMatch[1] as string) : ''),
      like_count: null,
      comment_count: null,
      share_count: null,
      creator_time: null,
      duration: null,
      music: null,
      hashtags: [tag],
      source: 'embed',
    });
  }
  return videos;
}

async function fetchTagHtml(tag: string, options: { force?: boolean; timeoutMs?: number } = {}): Promise<string> {
  const cachePath = path.join(CACHE_DIR, `_embed_${slugify(tag)}.html`);
  if (!options.force) {
    try {
      const stat = fs.statSync(cachePath);
      if (Date.now() - stat.mtimeMs < HTML_CACHE_TTL) return fs.readFileSync(cachePath, 'utf8');
    } catch {
      /* no cache */
    }
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || 20000);
  try {
    const response = await fetch(`${EMBED_BASE}${encodeURIComponent(tag)}`, {
      headers: {
        'User-Agent': UA,
        'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`embed HTTP ${response.status}`);
    const html = await response.text();
    try {
      fs.writeFileSync(cachePath, html, 'utf8');
    } catch {
      /* ignore */
    }
    return html;
  } finally {
    clearTimeout(timer);
  }
}

export async function videosForTag(tag: string, options: { force?: boolean; timeoutMs?: number } = {}): Promise<VideoItem[]> {
  const html = await fetchTagHtml(tag, options);
  return parseTagPage(html, tag);
}

function rotate<T>(list: T[], count: number, seed: number): T[] {
  if (list.length <= count) return list.slice();
  const start = Math.abs(seed) % list.length;
  const out: T[] = [];
  for (let i = 0; i < count; i++) out.push(list[(start + i) % list.length] as T);
  return out;
}

export async function videosForTags(
  tags: string[],
  options: { concurrency?: number; timeoutMs?: number } = {}
): Promise<VideoItem[]> {
  const results = await runPool(tags, options.concurrency || 5, (tag) => videosForTag(tag, options));
  const collected: VideoItem[] = [];
  const seen = new Set<string>();
  for (const result of results) {
    if (!result.ok) continue;
    for (const video of result.value) {
      if (seen.has(video.video_id)) continue;
      seen.add(video.video_id);
      collected.push(video);
    }
  }
  return collected;
}

export async function videosForCategory(
  categoryId: string,
  options: { tagCount?: number; seed?: number; concurrency?: number; extraTags?: string[] } = {}
): Promise<VideoItem[]> {
  const base = TAG_MAP[categoryId] || [categoryId];
  const tags = [...new Set([...base, ...(options.extraTags || [])])];
  const wanted = Math.max(1, Math.min(options.tagCount || 8, tags.length));
  const seed = options.seed != null ? options.seed : Math.floor(Date.now() / (10 * 60 * 1000));
  return videosForTags(rotate(tags, wanted, seed), { concurrency: options.concurrency || 5 });
}

export async function videosForQuery(query: string, options: { concurrency?: number } = {}): Promise<VideoItem[]> {
  const slug = slugify(query);
  if (!slug) return [];
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  const candidates = [...new Set([slug, ...(words.length > 1 ? [words.join('')] : []), ...words])].slice(0, 8);
  return videosForTags(candidates, { concurrency: options.concurrency || 4 });
}

export function allTags(): string[] {
  const set = new Set<string>();
  for (const tags of Object.values(TAG_MAP)) for (const tag of tags) set.add(tag);
  return [...set];
}
