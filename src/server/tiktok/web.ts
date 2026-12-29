import { PROXY_BASE } from '../config';
import { decodeEntities, num, parseCount } from '../util';
import type { VideoItem } from '../types';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const HEADERS = {
  'User-Agent': UA,
  'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
  Accept: 'text/html,application/xhtml+xml',
};

export async function fetchText(url: string, timeoutMs = 20000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { headers: HEADERS, signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

function embeddedScope(html: string): Record<string, unknown> | null {
  const match = String(html).match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) return null;
  try {
    const data = JSON.parse(decodeEntities(match[1] as string));
    return data && data.__DEFAULT_SCOPE__ ? (data.__DEFAULT_SCOPE__ as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export interface WebProfile {
  username: string | null;
  nickname: string | null;
  avatar: string | null;
  verified: boolean;
  private: boolean;
  bio: string | null;
  followers: number | null;
  following: number | null;
  likes: number | null;
  videos: number | null;
  profile_url: string | null;
  user_id: string | null;
  region: string | null;
  language: string | null;
  source: string;
}

export function parseUserPage(html: string): WebProfile | null {
  const scope = embeddedScope(html);
  if (!scope) return null;
  const detail = scope['webapp.user-detail'] as { userInfo?: Record<string, unknown> } | undefined;
  if (!detail || !detail.userInfo) return null;
  const info = detail.userInfo;
  const user = (info.user || {}) as Record<string, unknown>;
  const stats = (info.stats || {}) as Record<string, unknown>;
  const uniqueId = (user.uniqueId as string) || null;
  return {
    username: uniqueId ? `@${uniqueId}` : null,
    nickname: (user.nickname as string) || null,
    avatar: (user.avatarLarger as string) || (user.avatarMedium as string) || null,
    verified: Boolean(user.verified),
    private: Boolean(user.privateAccount),
    bio: (user.signature as string) || null,
    followers: num(stats.followerCount),
    following: num(stats.followingCount),
    likes: num(stats.heartCount != null ? stats.heartCount : stats.heart),
    videos: num(stats.videoCount),
    profile_url: uniqueId ? `https://www.tiktok.com/@${uniqueId}` : null,
    user_id: user.id ? String(user.id) : null,
    region: (user.region as string) || null,
    language: (user.language as string) || null,
    source: 'tiktok-web',
  };
}

async function fetchTextViaProxy(target: string, timeoutMs = 30000): Promise<string> {
  const url = `${PROXY_BASE}${encodeURIComponent(target)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { headers: { ...HEADERS, Accept: 'text/html' }, signal: controller.signal });
    if (!response.ok) throw new Error(`proxy HTTP ${response.status}`);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchUserProfile(username: string): Promise<WebProfile> {
  const handle = String(username || '').replace(/^@+/, '').trim();
  if (!handle) throw new Error('missing_username');
  const target = `https://www.tiktok.com/@${encodeURIComponent(handle)}`;
  let directError: Error | null = null;
  try {
    const html = await fetchText(target, 25000);
    const profile = parseUserPage(html);
    if (profile) return profile;
    directError = new Error('profile_not_found');
  } catch (error) {
    directError = error as Error;
  }
  const html = await fetchTextViaProxy(target, 30000);
  const profile = parseUserPage(html);
  if (!profile) throw directError || new Error('profile_not_found');
  return profile;
}

export function parseEmbedVideos(html: string): VideoItem[] {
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
      hashtags: [],
      source: 'embed-user',
    });
  }
  return videos;
}

export async function fetchUserEmbed(username: string): Promise<VideoItem[]> {
  const handle = String(username || '').replace(/^@+/, '').trim();
  if (!handle) return [];
  const html = await fetchText(`https://www.tiktok.com/embed/@${encodeURIComponent(handle)}`, 20000);
  return parseEmbedVideos(html);
}
