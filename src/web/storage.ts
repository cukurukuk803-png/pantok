import type { VideoItem } from './types';

export function readStored<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value == null ? fallback : JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function writeStored(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export interface WatchedVideo { video: VideoItem; watchedAt: number }

export function readHistory(): WatchedVideo[] {
  const value = readStored<unknown>('pantok_history', []);
  return Array.isArray(value) ? value.filter((item): item is WatchedVideo =>
    item && typeof item.video?.video_id === 'string' && Number.isFinite(item.watchedAt)
  ).slice(0, 150) : [];
}

export function addHistory(video: VideoItem): WatchedVideo[] {
  const items = [{ video, watchedAt: Date.now() }, ...readHistory().filter((item) => item.video.video_id !== video.video_id)].slice(0, 150);
  writeStored('pantok_history', items);
  return items;
}

export function exportLibrary(saved: VideoItem[], liked: VideoItem[], history: WatchedVideo[]): void {
  const data = { app: 'Pantok', version: 3, exportedAt: new Date().toISOString(), saved, liked, history };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `pantok-library-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
