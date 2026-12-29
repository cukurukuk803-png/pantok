import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { api, streamUrl } from '../api';
import { Icon, Spinner } from '../components/Icons';
import { VideoCard } from '../components/VideoCard';
import { fmtCount } from '../ui';
import type { DramaCard, DownloadResponse, FeedItem, VideoItem } from '../types';

const srcCache = new Map<string, string>();
const failed = new Set<string>();
const fallbackTried = new Set<string>();
const mediaUrls = new Map<string, string[]>();
const mediaIndex = new Map<string, number>();
const srcChangedAt = new Map<string, number>();

export interface WatchEvent {
  video_id: string;
  category?: string | null;
  tags: string[];
  dwell_ms: number;
  replays: number;
  liked: boolean;
  skipped: boolean;
}

interface FeedProps {
  lang: 'id' | 'en';
  t: (key: string) => string;
  items: FeedItem[];
  loading: boolean;
  loadingMore: boolean;
  warming: boolean;
  hasMore: boolean;
  muted: boolean;
  autoplay: boolean;
  speed: number;
  dataSaver: boolean;
  clean: boolean;
  onOpenVideoSettings: (video: VideoItem) => void;
  liked: Set<string>;
  saved: Set<string>;
  onToggleMute: () => void;
  onAutoplayMuted: () => void;
  onToggleLike: (video: VideoItem) => void;
  onToggleSave: (video: VideoItem) => void;
  onLoadMore: () => void;
  onRefresh: () => void;
  onOpenComments: (video: VideoItem) => void;
  onOpenDownload: (video: VideoItem) => void;
  onOpenMore: (video: VideoItem) => void;
  onOpenShare: (video: VideoItem) => void;
  onOpenProfile: (username: string) => void;
  onOpenDrama: (drama: DramaCard) => void;
  onActive: (video: VideoItem, next?: VideoItem) => void;
  onEvent: (event: WatchEvent) => void;
  onToast: (message: string) => void;
  onSettings: () => void;
  hiddenIds: Set<string>;
}

function isDrama(item: FeedItem): item is DramaCard {
  return (item as DramaCard).type === 'drama';
}

function asVideo(item: FeedItem | undefined): VideoItem | null {
  return item && !isDrama(item) ? item : null;
}

export function Feed(props: FeedProps) {
  const { t, items, hiddenIds } = props;
  const visible = useMemo(() => items.filter((item) => isDrama(item) || !hiddenIds.has((item as VideoItem).video_id)), [items, hiddenIds]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [srcMap, setSrcMap] = useState<Record<string, string>>({});
  const srcMapRef = useRef<Record<string, string>>({});
  const [failedMap, setFailedMap] = useState<Record<string, boolean>>({});
  const errorTimers = useRef<Record<string, number>>({});

  useEffect(() => {
    srcMapRef.current = srcMap;
  }, [srcMap]);

  useEffect(() => () => {
    for (const timer of Object.values(errorTimers.current)) window.clearTimeout(timer);
    errorTimers.current = {};
  }, []);
  const [loadingSrc, setLoadingSrc] = useState<Record<string, boolean>>({});
  const activeRef = useRef(0);
  const eventRef = useRef<WatchEvent | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const likedRef = useRef(props.liked);
  const propsRef = useRef(props);
  likedRef.current = props.liked;
  propsRef.current = props;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const itemStart = useRef(performance.now());

  const recordLeave = useCallback(() => {
    const current = eventRef.current;
    if (!current) return;
    current.dwell_ms += Math.max(0, Date.now() - itemStart.current);
    propsRef.current.onEvent(current);
    eventRef.current = null;
  }, []);

  const startEvent = useCallback((video: VideoItem) => {
    eventRef.current = {
      video_id: video.video_id,
      category: video.category || null,
      tags: video.hashtags || [],
      dwell_ms: 0,
      replays: 0,
      liked: likedRef.current.has(video.video_id),
      skipped: false,
    };
    itemStart.current = Date.now();
  }, []);

  const enterItem = useCallback((index: number) => {
    if (index === activeRef.current) return;
    recordLeave();
    activeRef.current = index;
    setActiveIndex(index);
    const item = visibleRef.current[index];
    const video = asVideo(item);
    if (video) {
      startEvent(video);
      const next = asVideo(visibleRef.current[index + 1]);
      propsRef.current.onActive(video, next || undefined);
    }
  }, [recordLeave, startEvent]);

  const firstVideoId = visible.find((item) => !isDrama(item))?.video_id || '';

  useEffect(() => {
    activeRef.current = 0;
    setActiveIndex(0);
    if (eventRef.current) {
      propsRef.current.onEvent(eventRef.current);
      eventRef.current = null;
    }
    const first = asVideo(visibleRef.current[0]);
    if (first) {
      startEvent(first);
      propsRef.current.onActive(first, asVideo(visibleRef.current[1]) || undefined);
    }
  }, [firstVideoId, startEvent]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (!eventRef.current) return;
      const now = Date.now();
      eventRef.current.dwell_ms += Math.max(0, now - itemStart.current);
      itemStart.current = now;
      if (eventRef.current.dwell_ms > 90000) {
        propsRef.current.onEvent({ ...eventRef.current });
        eventRef.current.dwell_ms = 0;
      }
    }, 15000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const onHide = () => {
      if (document.hidden) recordLeave();
      else { const video = asVideo(visibleRef.current[activeRef.current]); if (video) startEvent(video); }
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      recordLeave();
    };
  }, [recordLeave, startEvent]);

  const putSrc = useCallback((id: string, url: string) => {
    const timer = errorTimers.current[id];
    if (timer) {
      window.clearTimeout(timer);
      delete errorTimers.current[id];
    }
    srcCache.set(id, url);
    srcChangedAt.set(id, Date.now());
    setSrcMap((map) => ({ ...map, [id]: url }));
  }, []);

  const loadSrc = useCallback(async (video: VideoItem, forceDownload = false) => {
    if (failed.has(video.video_id)) return;
    if (!forceDownload) {
      const cached = srcCache.get(video.video_id);
      if (cached) {
        setSrcMap((map) => (map[video.video_id] ? map : { ...map, [video.video_id]: cached }));
        return;
      }
      if (video.play_url) {
        putSrc(video.video_id, video.play_url);
        return;
      }
    }
    setLoadingSrc((map) => ({ ...map, [video.video_id]: true }));
    try {
      const content = await api<DownloadResponse>(`/api/download?url=${encodeURIComponent(video.video_url || '')}`);
      const media = content.media || [];
      const videos = media.filter((item) => item.content_type === 'video' && item.url);
      if (!videos.length) throw new Error('no_media');
      mediaUrls.set(video.video_id, videos.map((item) => item.url));
      mediaIndex.set(video.video_id, 0);
      putSrc(video.video_id, streamUrl(videos[0]?.url as string));
    } catch {
      if (forceDownload && video.play_url) {
        putSrc(video.video_id, `${video.play_url}#retry=${Date.now()}`);
        return;
      }
      failed.add(video.video_id);
      propsRef.current.onToast(t('feed.playError'));
    } finally {
      setLoadingSrc((map) => ({ ...map, [video.video_id]: false }));
    }
  }, [t, putSrc]);

  useEffect(() => {
    const current = asVideo(visible[activeIndex]);
    if (current && eventRef.current && eventRef.current.video_id !== current.video_id) {
      recordLeave();
      startEvent(current);
      propsRef.current.onActive(current, asVideo(visible[activeIndex + 1]) || undefined);
    }
  }, [visible, activeIndex, recordLeave, startEvent]);

  useEffect(() => {
    const item = asVideo(visible[activeIndex]);
    if (item) loadSrc(item);
    if (!props.dataSaver) {
      const next = asVideo(visible[activeIndex + 1]);
      if (next) loadSrc(next);
    }
  }, [activeIndex, visible, loadSrc, props.dataSaver]);

  const markFailed = useCallback((video: VideoItem) => {
    failed.add(video.video_id);
    setFailedMap((map) => ({ ...map, [video.video_id]: true }));
    try {
      const probe = document.createElement('video');
      if (!probe.canPlayType('video/mp4; codecs="avc1.42E01E"')) return;
    } catch {
      return;
    }
    propsRef.current.onToast(t('feed.playError'));
  }, [t]);

  const handleVideoError = (video: VideoItem, failedSrc: string | null) => {
    const id = video.video_id;
    if (failed.has(id)) return;
    const current = srcMapRef.current[id];
    if (failedSrc && current && current !== failedSrc) return;
    if (Date.now() - (srcChangedAt.get(id) || 0) < 1200) {
      if (errorTimers.current[id]) return;
      errorTimers.current[id] = window.setTimeout(() => {
        delete errorTimers.current[id];
        handleVideoError(video, failedSrc);
      }, 1300);
      return;
    }

    const list = mediaUrls.get(id) || [];
    const nextIndex = (mediaIndex.get(id) ?? -1) + 1;
    const next = list[nextIndex];
    if (next) {
      mediaIndex.set(id, nextIndex);
      putSrc(id, streamUrl(next));
      return;
    }
    if (fallbackTried.has(id)) {
      markFailed(video);
      return;
    }
    fallbackTried.add(id);
    if (!video.video_url) {
      markFailed(video);
      return;
    }
    srcChangedAt.set(id, Date.now());
    setSrcMap((map) => {
      const copy = { ...map };
      delete copy[id];
      return copy;
    });
    setLoadingSrc((map) => ({ ...map, [id]: true }));
    api<DownloadResponse>(`/api/download?url=${encodeURIComponent(video.video_url || '')}`)
      .then((content) => {
        const media = content.media || [];
        const videos = media.filter((item) => item.content_type === 'video' && item.url);
        if (!videos.length) throw new Error('no_media');
        mediaUrls.set(id, videos.map((item) => item.url));
        mediaIndex.set(id, 0);
        putSrc(id, streamUrl(videos[0]?.url as string));
      })
      .catch(() => {
        markFailed(video);
      })
      .finally(() => {
        setLoadingSrc((map) => ({ ...map, [id]: false }));
      });
  };

  const retrySrc = useCallback((video: VideoItem) => {
    const id = video.video_id;
    failed.delete(id);
    fallbackTried.delete(id);
    mediaUrls.delete(id);
    mediaIndex.delete(id);
    srcChangedAt.delete(id);
    srcCache.delete(id);
    const timer = errorTimers.current[id];
    if (timer) {
      window.clearTimeout(timer);
      delete errorTimers.current[id];
    }
    setFailedMap((map) => {
      const next = { ...map };
      delete next[id];
      return next;
    });
    if (video.video_url) {
      void loadSrc(video, true);
      return;
    }
    if (video.play_url) {
      putSrc(id, `${video.play_url}#retry=${Date.now()}`);
      return;
    }
    void loadSrc(video);
  }, [loadSrc, putSrc]);

  const handleReplay = useCallback((video: VideoItem) => {
    if (eventRef.current && eventRef.current.video_id === video.video_id) eventRef.current.replays += 1;
  }, []);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) propsRef.current.onLoadMore();
    }, { root: scrollRef.current, rootMargin: '0px 0px 80% 0px', threshold: 0.01 });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [visible.length]);

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const height = el.clientHeight || 1;
    const index = Math.round(el.scrollTop / height);
    if (index !== activeRef.current) enterItem(index);
  }, [enterItem]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (document.querySelector('[role="dialog"][aria-modal="true"]:not([aria-hidden="true"])') || document.querySelector('.modal.on')) return;
      if (target?.closest('input, textarea, select, button, a, [role=slider], [contenteditable]')) return;
      const el = scrollRef.current;
      if (!el) return;
      if (event.key === 'ArrowDown' || event.key === 'j') {
        event.preventDefault();
        el.scrollBy({ top: el.clientHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduced' ? 'auto' : 'smooth' });
      } else if (event.key === 'ArrowUp' || event.key === 'k') {
        event.preventDefault();
        el.scrollBy({ top: -el.clientHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduced' ? 'auto' : 'smooth' });
      } else if (event.key === ' ') {
        event.preventDefault();
        const video = document.getElementById(`video-${asVideo(visibleRef.current[activeRef.current])?.video_id || ''}`) as HTMLVideoElement | null;
        if (video) {
          if (!video.paused) {
            video.pause();
          } else {
            video.muted = propsRef.current.muted;
            video.play().catch((error: DOMException) => {
              if (error && error.name === 'NotAllowedError' && !video.muted) {
                video.muted = true;
                propsRef.current.onAutoplayMuted();
                video.play().catch(() => undefined);
              }
            });
          }
        }
      } else if (event.key === 'm') {
        propsRef.current.onToggleMute();
      } else if (event.key === 'l') {
        const video = asVideo(visibleRef.current[activeRef.current]);
        if (video) propsRef.current.onToggleLike(video);
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        const video = document.getElementById(`video-${asVideo(visibleRef.current[activeRef.current])?.video_id || ''}`) as HTMLVideoElement | null;
        if (video) video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + (event.key === 'ArrowRight' ? 5 : -5)));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={`view feed-view ${props.clean ? 'clean' : ''}`}>
      <div className="feed-topbar">
        <div className="brand">PANTOK</div>
        <div className="top-actions">
          <button className="pill-btn" onClick={props.onRefresh} aria-label={t('a11y.refresh')}>
            <Icon name="refresh" />
          </button>
          <button className="pill-btn" onClick={props.onToggleMute} aria-label={props.muted ? t('a11y.unmute') : t('a11y.mute')}>
            <Icon name={props.muted ? 'mute' : 'unmute'} />
          </button>
          <button className="pill-btn" onClick={props.onSettings} aria-label={t('a11y.settings')}>
            <Icon name="settings" />
          </button>
        </div>
      </div>

      <div className="feed-scroll" ref={scrollRef} onScroll={onScroll}>
        {visible.map((item, index) => {
          if (isDrama(item)) {
            return (
              <section className="feed-item drama-card" key={`drama-${item.drama_id}`} onClick={() => props.onOpenDrama(item)}>
                {item.cover_url ? <img className="cover" src={item.cover_url} alt="" loading="lazy" /> : null}
                <div className="shade" />
                <div className="drama-badge"><Icon name="drama" /><span>{item.source_label || 'Drama'}</span></div>
                <div className="drama-info">
                  <h2>{item.title}</h2>
                  <div className="meta-row">
                    {item.total_episodes ? <span><b>{fmtCount(item.total_episodes)}</b> {t('drama.episodes')}</span> : null}
                    {item.rating != null && item.rating !== '' ? <span><b>★ {item.rating}</b></span> : null}
                    {item.drama_status ? <span>{item.drama_status}</span> : null}
                  </div>
                  {item.tags?.length ? <div className="pills">{item.tags.slice(0, 3).map((tag) => <span className="pill" key={tag}>#{tag}</span>)}</div> : null}
                  <button className="drama-cta" onClick={(event) => { event.stopPropagation(); props.onOpenDrama(item); }}>
                    <Icon name="play" /><span>{t('drama.watch')}</span>
                  </button>
                </div>
              </section>
            );
          }
          return (
            <VideoCard
              key={item.video_id}
              video={item}
              active={index === activeIndex}
              near={Math.abs(index - activeIndex) <= 1}
              src={srcMap[item.video_id] || null}
              loadingSrc={Boolean(loadingSrc[item.video_id])}
              muted={props.muted}
              speed={props.speed}
              dataSaver={props.dataSaver}
              autoplay={props.autoplay}
              liked={props.liked.has(item.video_id)}
              saved={props.saved.has(item.video_id)}
              t={t}
              onLike={props.onToggleLike}
              onSave={props.onToggleSave}
              onComments={props.onOpenComments}
              onDownload={props.onOpenDownload}
              onMore={props.onOpenMore}
              onShare={props.onOpenShare}
              onProfile={props.onOpenProfile}
              onNeedSrc={loadSrc}
              onError={handleVideoError}
              onRetry={retrySrc}
              failed={Boolean(failedMap[item.video_id])}
              onReplay={handleReplay}
              onAutoplayMuted={props.onAutoplayMuted}
              onOpenVideoSettings={props.onOpenVideoSettings}
            />
          );
        })}
        <div ref={sentinelRef} style={{ height: '2px' }} />
      </div>

      {props.loadingMore ? <div className="feed-loader"><Spinner size={24} /></div> : null}
      {props.warming ? (
        <div className="feed-banner">
          <Spinner size={16} />
          <span>{t('feed.warming')}</span>
        </div>
      ) : null}
      {!props.items.length && !props.loading ? (
        <div className="feed-empty">
          <Icon name="discover" className="big" />
          <h3>{t('feed.empty')}</h3>
          <p>{t('feed.emptySub')}</p>
          <button className="btn btn-ghost" onClick={props.onRefresh}>{t('common.retry')}</button>
        </div>
      ) : null}
      {props.loading ? <div className="feed-empty"><Spinner size={28} /></div> : null}
      {!props.hasMore && props.items.length > 0 && !props.loadingMore ? (
        <div className="feed-loader" style={{ opacity: 0.6 }}><span style={{ fontSize: '12px' }}>{t('feed.end')}</span></div>
      ) : null}
    </div>
  );
}
