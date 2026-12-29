import type { VideoItem } from './types';

export function sanitizeVideo(value: unknown, id: string): VideoItem | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (input.video_id !== id) return null;
  const video: VideoItem = { video_id: id, type: 'tiktok' };
  for (const key of ['title', 'author', 'category'] as const) {
    if (typeof input[key] === 'string') video[key] = input[key].slice(0, key === 'title' ? 2000 : 100);
  }
  for (const key of ['cover', 'video_url', 'author_url', 'play_url'] as const) {
    if (typeof input[key] !== 'string' || input[key].length > 4096) continue;
    try {
      const url = new URL(input[key]);
      if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) video[key] = url.href;
    } catch {}
  }
  for (const key of ['duration', 'play_count', 'like_count', 'comment_count', 'share_count'] as const) {
    if (typeof input[key] === 'number' && Number.isFinite(input[key]) && input[key] >= 0) video[key] = input[key];
  }
  if (Array.isArray(input.hashtags)) video.hashtags = input.hashtags.filter((tag): tag is string => typeof tag === 'string').slice(0, 20).map((tag) => tag.slice(0, 80));
  return video;
}
