import { poolVideos } from './pool';
import { hashSeed, mulberry32 } from './util';
import type { Session, SessionEvent, VideoItem } from './types';

export interface Affinity {
  categories: Record<string, number>;
  tags: Record<string, number>;
  likedTags: Record<string, number>;
}

export function affinityFromSession(session: Session | null): Affinity {
  const affinity: Affinity = { categories: {}, tags: {}, likedTags: {} };
  for (const event of session?.events || []) {
    const dwell = Math.max(0, Number(event.dwell_ms) || 0);
    const replays = Math.max(0, Number(event.replays) || 0);
    let weight = Math.min(3, dwell / 8000);
    weight += Math.min(2, replays * 0.6);
    if (event.liked) weight += 3;
    if (event.skipped) weight -= 2;
    if (!weight) continue;
    if (event.category) affinity.categories[event.category] = (affinity.categories[event.category] || 0) + weight;
    for (const tag of (event.tags || []).slice(0, 6)) {
      affinity.tags[tag] = (affinity.tags[tag] || 0) + weight * 0.5;
      if (event.liked) affinity.likedTags[tag] = (affinity.likedTags[tag] || 0) + 1;
    }
  }
  return affinity;
}

function videoScore(video: VideoItem, affinity: Affinity, random: number): number {
  let score = random * 1.6;
  const category = video.category || '';
  score += (affinity.categories[category] || 0) * 1.15;
  for (const tag of video.hashtags || []) {
    score += (affinity.tags[tag] || 0) * 0.7;
    score += (affinity.likedTags[tag] || 0) * 1.1;
  }
  if (video.like_count) score += Math.min(1.4, Math.log10(video.like_count + 1) * 0.2);
  if (video.play_count) score += Math.min(0.8, Math.log10(video.play_count + 1) * 0.1);
  if (video.play_count && video.like_count) {
    const ratio = video.like_count / Math.max(1, video.play_count);
    if (ratio > 0.04) score += Math.min(0.7, ratio * 4);
  }
  if (video.duration && video.duration >= 6 && video.duration <= 180) score += 0.18;
  if (video.music) score += 0.08;
  const lastSeen = Number(video.last_seen_at) || 0;
  if (lastSeen) {
    const ageHours = Math.max(0, (Date.now() - lastSeen) / 3600000);
    score += Math.exp(-ageHours / 36) * 0.9;
  }
  if (!video.title) score -= 0.2;
  if (!video.cover) score -= 0.12;
  if (!video.author) score -= 0.1;
  return score;
}

export interface PersonalizedFeed {
  videos: VideoItem[];
  poolSize: number;
}

export function buildPersonalizedFeed(session: Session | null, selected: string[]): PersonalizedFeed {
  const affinity = affinityFromSession(session);
  const seenSet = new Set(session?.seen_ids || []);
  const candidates: VideoItem[] = [];
  const dedupe = new Set<string>();
  const add = (video: VideoItem): void => {
    if (!video || !video.video_id || dedupe.has(video.video_id)) return;
    dedupe.add(video.video_id);
    candidates.push(video);
  };
  for (const category of selected) for (const video of poolVideos(category)) add(video);
  for (const video of poolVideos('trending')) add(video);

  const seed = `${session?.session_id || 'guest'}:${new Date().toISOString().slice(0, 13)}:${candidates.length}`;
  const random = mulberry32(hashSeed(seed));
  const fresh: Array<{ video: VideoItem; score: number }> = [];
  const seenVideos: Array<{ video: VideoItem; score: number }> = [];
  for (const video of candidates) {
    const item = { video, score: videoScore(video, affinity, random()) };
    if (seenSet.has(video.video_id)) seenVideos.push(item);
    else fresh.push(item);
  }
  fresh.sort((a, b) => b.score - a.score);
  seenVideos.sort((a, b) => b.score - a.score);
  const includeSeen = fresh.length < candidates.length * 0.3;
  const ordered = includeSeen ? fresh.concat(seenVideos) : fresh;
  return { videos: ordered.map((item) => item.video), poolSize: candidates.length };
}

export function sanitizeEvent(raw: unknown): SessionEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  if (!value.video_id) return null;
  return {
    video_id: String(value.video_id).slice(0, 40),
    category: typeof value.category === 'string' ? value.category.slice(0, 30) : null,
    tags: Array.isArray(value.tags) ? value.tags.slice(0, 8).map((tag) => String(tag).slice(0, 40)) : [],
    dwell_ms: Math.max(0, Math.min(600000, Number(value.dwell_ms) || 0)),
    replays: Math.max(0, Math.min(100, Number(value.replays) || 0)),
    liked: Boolean(value.liked),
    skipped: Boolean(value.skipped),
    at: Date.now(),
  };
}
