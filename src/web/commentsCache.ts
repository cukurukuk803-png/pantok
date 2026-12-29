import { api } from './api';
import type { CommentsResponse, VideoItem } from './types';

const cache = new Map<string, CommentsResponse>();
const inflight = new Map<string, Promise<CommentsResponse>>();
const failed = new Set<string>();

export function cachedComments(video: VideoItem | null): CommentsResponse | null {
  if (!video) return null;
  return cache.get(video.video_id) || null;
}

export function primeComments(video: VideoItem, data: CommentsResponse): void {
  cache.set(video.video_id, data);
}

export function loadComments(video: VideoItem, options: { replies?: boolean } = {}): Promise<CommentsResponse> {
  const hit = cache.get(video.video_id);
  if (hit && !options.replies) return Promise.resolve(hit);
  if (!options.replies && failed.has(video.video_id)) {
    return Promise.reject(new Error('comments_failed'));
  }
  const key = `${video.video_id}:${options.replies ? 'full' : 'quick'}`;
  const pending = inflight.get(key);
  if (pending) return pending;
  const url = video.video_url || '';
  if (!url) return Promise.reject(new Error('missing_url'));
  const pages = options.replies ? 6 : 4;
  const task = api<CommentsResponse>(`/api/comments?url=${encodeURIComponent(url)}${options.replies ? '&replies=true' : `&pages=${pages}`}`)
    .then((data) => {
      if (!options.replies) cache.set(video.video_id, data);
      return data;
    })
    .catch((error) => {
      failed.add(video.video_id);
      throw error;
    })
    .finally(() => {
      inflight.delete(key);
    });
  inflight.set(key, task);
  return task;
}

export function prefetchComments(video: VideoItem | null | undefined): void {
  if (!video || !video.video_url) return;
  if (cache.has(video.video_id) || failed.has(video.video_id)) return;
  if (inflight.has(`${video.video_id}:quick`)) return;
  loadComments(video).catch(() => undefined);
}

export function prefetchCommentsBulk(videos: VideoItem[], limit = 6): void {
  const urls = videos
    .filter((video) => video && video.video_url)
    .slice(0, limit)
    .map((video) => video.video_url as string);
  if (!urls.length) return;
  api('/api/comments/prefetch', { method: 'POST', body: JSON.stringify({ urls }) }).catch(() => undefined);
}
