import { GETDL_API, PROXY_BASE } from './config';
import { humanSize, num } from './util';

export async function proxyFetch(target: string, options: { method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number } = {}): Promise<Response> {
  const url = `${PROXY_BASE}${encodeURIComponent(target)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || 60000);
  try {
    return await fetch(url, {
      method: options.method || 'GET',
      headers: options.headers,
      body: options.body,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export interface MediaItem {
  label: string;
  quality: string | null;
  format: string;
  content_type: string;
  file_size_bytes: number | null;
  file_size_human: string | null;
  file_size_source: string | null;
  url: string;
}

export interface MediaContent {
  platform: string | null;
  type: string | null;
  title: string | null;
  description: string | null;
  creator: { name: string; username: string | null; avatar: string | null } | null;
  thumbnail: string | null;
  duration_seconds: number | null;
  duration_human: string | null;
  available_formats: string[];
  media_count: number;
  media: MediaItem[];
  source: string;
}

interface ProxyFormat {
  id?: string;
  type?: string;
  qualityLabel?: string;
  extension?: string;
  size?: number | string;
  downloadUrl?: string;
}

export function normalizeProxyContent(body: unknown, inputUrl: string): MediaContent | null {
  const value = body as Record<string, unknown> | null;
  const result = value && value.result ? (value.result as Record<string, unknown>) : null;
  if (!value || value.success !== true || !result) return null;
  const formats = Array.isArray(result.formats) ? (result.formats as ProxyFormat[]) : [];
  const media: MediaItem[] = formats
    .map((format, index) => {
      const extension = String(format.extension || '').toLowerCase();
      const isAudio = String(format.type || '').toLowerCase() === 'audio' || /^(mp3|m4a|ogg|wav)$/.test(extension);
      const size = num(format.size);
      return {
        label: format.qualityLabel || `Format ${index + 1}`,
        quality: format.qualityLabel || null,
        format: extension || (isAudio ? 'mp3' : 'mp4'),
        content_type: isAudio ? 'audio' : 'video',
        file_size_bytes: size && size > 0 ? size : null,
        file_size_human: size && size > 0 ? humanSize(size) : null,
        file_size_source: null,
        url: format.downloadUrl || '',
      };
    })
    .filter((item) => item.url);

  const preview = (result.previewStreamUrl as string) || null;
  if (!media.length && preview) {
    media.push({
      label: 'Video',
      quality: null,
      format: 'mp4',
      content_type: 'video',
      file_size_bytes: null,
      file_size_human: null,
      file_size_source: null,
      url: preview,
    });
  }

  const duration = num(result.duration);
  return {
    platform: (value.platform as string) || null,
    type: (result.type as string) || 'video',
    title: (result.title as string) || null,
    description: null,
    creator: result.author ? { name: String(result.author), username: null, avatar: null } : null,
    thumbnail: (result.thumbnailUrl as string) || null,
    duration_seconds: duration,
    duration_human: duration ? new Date(duration * 1000).toISOString().substr(11, 8) : null,
    available_formats: [...new Set(media.map((item) => item.format))],
    media_count: media.length,
    media,
    source: 'proxy',
  };
}

export async function resolveViaProxy(inputUrl: string): Promise<MediaContent> {
  const response = await proxyFetch(GETDL_API, {
    method: 'POST',
    timeoutMs: 60000,
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://www.getdl.space',
      Referer: 'https://www.getdl.space/en',
    },
    body: JSON.stringify({ url: inputUrl }),
  });
  if (!response.ok) {
    const error = new Error(`proxy upstream HTTP ${response.status}`);
    throw error;
  }
  const body = await response.json().catch(() => null);
  const content = normalizeProxyContent(body, inputUrl);
  if (!content) throw new Error('proxy returned no media');
  return content;
}
