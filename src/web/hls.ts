export interface HlsInstance {
  loadSource(url: string): void;
  attachMedia(media: HTMLMediaElement): void;
  destroy(): void;
  on?(event: string, handler: (...args: unknown[]) => void): void;
}

export interface HlsConstructor {
  isSupported(): boolean;
  new (config?: Record<string, unknown>): HlsInstance;
}

declare global {
  interface Window {
    Hls?: HlsConstructor;
    __pantokHls?: Promise<HlsConstructor>;
  }
}

const SOURCES = [
  'https://cdn.jsdelivr.net/npm/hls.js@1.5.20/dist/hls.min.js',
  'https://unpkg.com/hls.js@1.5.20/dist/hls.min.js',
];

function inject(src: string): Promise<HlsConstructor> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.onload = () => {
      if (window.Hls) resolve(window.Hls);
      else reject(new Error('hls_missing'));
    };
    script.onerror = () => reject(new Error('hls_load_failed'));
    document.head.appendChild(script);
  });
}

export function loadHls(): Promise<HlsConstructor> {
  if (window.Hls) return Promise.resolve(window.Hls);
  if (window.__pantokHls) return window.__pantokHls;
  window.__pantokHls = (async () => {
    let lastError: Error | null = null;
    for (const src of SOURCES) {
      try {
        return await inject(src);
      } catch (error) {
        lastError = error as Error;
      }
    }
    window.__pantokHls = undefined;
    throw lastError || new Error('hls_unavailable');
  })();
  return window.__pantokHls;
}
