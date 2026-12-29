import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { Icon, Spinner } from './Icons';
import { Avatar, fmtCount } from '../ui';
import type { VideoItem } from '../types';

export interface VideoCardProps {
  video: VideoItem;
  active: boolean;
  near: boolean;
  src: string | null;
  loadingSrc: boolean;
  muted: boolean;
  speed: number;
  dataSaver: boolean;
  autoplay: boolean;
  liked: boolean;
  saved: boolean;
  t: (key: string) => string;
  onLike: (video: VideoItem) => void;
  onSave: (video: VideoItem) => void;
  onComments: (video: VideoItem) => void;
  onDownload: (video: VideoItem) => void;
  onMore: (video: VideoItem) => void;
  onShare: (video: VideoItem) => void;
  onProfile: (username: string) => void;
  onNeedSrc: (video: VideoItem) => void;
  onError: (video: VideoItem, src: string | null) => void;
  onRetry: (video: VideoItem) => void;
  failed: boolean;
  onReplay: (video: VideoItem) => void;
  onAutoplayMuted?: () => void;
  onOpenVideoSettings: (video: VideoItem) => void;
}

export function VideoCard(props: VideoCardProps) {
  const { video, active, src, t } = props;
  const videoRef = useRef<HTMLVideoElement>(null);
  const barRef = useRef<HTMLElement>(null);
  const seekRef = useRef<HTMLDivElement>(null);
  const holdTimer = useRef<number | null>(null);
  const holdActive = useRef(false);
  const holdMode = useRef<'speed' | 'menu' | null>(null);
  const moved = useRef(false);
  const startPoint = useRef({ x: 0, y: 0 });
  const lastTap = useRef(0);
  const lastTime = useRef(0);
  const onErrorRef = useRef(props.onError);
  onErrorRef.current = props.onError;
  const [paused, setPaused] = useState(true);
  const [holding, setHolding] = useState(false);
  const [bursts, setBursts] = useState<Array<{ id: number; x: number; y: number }>>([]);
  const [expanded, setExpanded] = useState(false);
  const [sourceFailed, setSourceFailed] = useState(false);

  const music = video.music
    ? `${video.music.title || ''}${video.music.title && video.music.author ? ' · ' : ''}${video.music.author || ''}`
    : '';

  const playWithSound = useCallback((el: HTMLVideoElement) => {
    el.muted = props.muted;
    const attempt = el.play();
    if (!attempt) return;
    attempt.catch((error: DOMException) => {
      if (error && error.name === 'NotAllowedError' && !el.muted) {
        el.muted = true;
        props.onAutoplayMuted?.();
        el.play().catch(() => undefined);
      }
    });
  }, [props.muted, props.onAutoplayMuted]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = props.muted;
  }, [props.muted]);

  useEffect(() => {
    setSourceFailed(false);
  }, [src]);

  useEffect(() => {
    const onUnlock = () => {
      if (!active) return;
      const el = videoRef.current;
      if (!el || !el.src) return;
      playWithSound(el);
    };
    window.addEventListener('pantok:unlock', onUnlock);
    return () => window.removeEventListener('pantok:unlock', onUnlock);
  }, [active, playWithSound]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (!active) {
      el.pause();
      el.playbackRate = props.speed;
      return;
    }
    el.playbackRate = props.speed;
    if (props.autoplay && src && !document.hidden) playWithSound(el);
    else el.pause();
  }, [active, src, props.autoplay, props.speed, playWithSound]);

  useEffect(() => {
    if (active) return;
    setExpanded(false);
    const el = videoRef.current;
    if (!el) return;
    try {
      el.pause();
      if (el.currentTime !== 0) el.currentTime = 0;
    } catch {
      /* ignore */
    }
  }, [active]);

  useEffect(() => {
    if (!active || !src || !props.autoplay || props.failed) return;
    const timer = window.setTimeout(() => {
      const el = videoRef.current;
      if (!el || el.readyState >= 2 || !el.error) return;
      onErrorRef.current(video, src);
    }, 15000);
    return () => window.clearTimeout(timer);
  }, [active, src, props.autoplay, props.failed, video]);

  useEffect(() => {
    const visibility = () => {
      const el = videoRef.current;
      if (!el) return;
      if (document.hidden) el.pause();
      else if (active && props.autoplay && src) playWithSound(el);
    };
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [active, props.autoplay, src, playWithSound]);

  useEffect(() => () => { if (holdTimer.current) window.clearTimeout(holdTimer.current); }, []);

  const clearHold = () => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };

  const endHold = () => {
    if (!holdActive.current) return;
    const mode = holdMode.current;
    holdActive.current = false;
    holdMode.current = null;
    if (mode !== 'speed') return;
    setHolding(false);
    const el = videoRef.current;
    if (el) el.playbackRate = props.speed;
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(8);
  };

  const togglePlay = () => {
    const el = videoRef.current;
    if (props.failed || sourceFailed || (el && (el.error || el.networkState === 3))) {
      props.onRetry(video);
      return;
    }
    if (!el) return;
    if (!el.src) {
      props.onNeedSrc(video);
      return;
    }
    if (!el.paused && el.readyState < 2) {
      playWithSound(el);
      return;
    }
    if (el.paused) playWithSound(el);
    else el.pause();
  };

  const addBurst = (x: number, y: number) => {
    const id = Date.now() + Math.random();
    setBursts((current) => [...current, { id, x, y }]);
    window.setTimeout(() => setBursts((current) => current.filter((item) => item.id !== id)), 750);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const el = videoRef.current;
    if (el) el.muted = props.muted;
    try {
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    moved.current = false;
    startPoint.current = { x: event.clientX, y: event.clientY };
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / Math.max(1, rect.width);
    const edge = ratio < 0.24 || ratio > 0.76;
    clearHold();
    holdMode.current = null;
    holdTimer.current = window.setTimeout(() => {
      holdActive.current = true;
      if (!edge) {
        holdMode.current = 'menu';
        setHolding(false);
        if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(12);
        props.onOpenVideoSettings(video);
        return;
      }
      holdMode.current = 'speed';
      setHolding(true);
      const el = videoRef.current;
      if (el) {
        el.playbackRate = 2;
        if (el.paused) playWithSound(el);
      }
      if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(14);
    }, 320);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (Math.abs(event.clientX - startPoint.current.x) > 12 || Math.abs(event.clientY - startPoint.current.y) > 12) {
      moved.current = true;
      clearHold();
      endHold();
    }
  };

  const onPointerUp = (event: PointerEvent) => {
    clearHold();
    try {
      (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    if (holdActive.current) {
      endHold();
      return;
    }
    if (moved.current) return;
    const now = Date.now();
    if (now - lastTap.current < 300) {
      lastTap.current = 0;
      const el = videoRef.current;
      if (el && el.paused) playWithSound(el);
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
      addBurst(event.clientX - rect.left, event.clientY - rect.top);
      if (!props.liked) props.onLike(video);
      return;
    }
    lastTap.current = now;
    togglePlay();
  };

  const onPointerLeave = () => {
    clearHold();
    endHold();
  };

  const onPointerCancel = () => {
    clearHold();
    endHold();
    lastTap.current = 0;
  };

  const seek = (event: PointerEvent) => {
    const el = videoRef.current;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    el.currentTime = ratio * el.duration;
    if (barRef.current) barRef.current.style.width = `${ratio * 100}%`;
  };

  const onTimeUpdate = () => {
    const el = videoRef.current;
    if (!el) return;
    if (seekRef.current && el.duration > 0) seekRef.current.setAttribute('aria-valuenow', String(Math.round(el.currentTime / el.duration * 100)));
    if (barRef.current && Number.isFinite(el.duration) && el.duration > 0) {
      barRef.current.style.width = `${(el.currentTime / el.duration) * 100}%`;
    }
    if (lastTime.current > 1 && el.currentTime < lastTime.current - 0.8) props.onReplay(video);
    lastTime.current = el.currentTime;
  };

  const share = () => props.onShare(video);

  return (
    <section className="feed-item">
      <video
        ref={videoRef}
        id={`video-${video.video_id}`}
        playsInline
        loop
        {...({ referrerpolicy: 'no-referrer' } as Record<string, string>)}
        muted={props.muted}
        preload={active ? (props.dataSaver ? 'metadata' : 'auto') : !props.dataSaver && props.near ? 'metadata' : 'none'}
        poster={video.cover || undefined}
        src={src || undefined}
        onTimeUpdate={onTimeUpdate}
        onPlay={() => {
          setPaused(false);
          setSourceFailed(false);
        }}
        onPause={() => setPaused(true)}
        onError={() => {
          setSourceFailed(true);
          props.onError(video, src || null);
        }}
        onContextMenu={(event) => event.preventDefault()}
      />
      <div className="shade" />
      <div className="shade-top" />

      <div
        className="gesture-layer"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onPointerLeave={onPointerLeave}
        onContextMenu={(event) => event.preventDefault()}
        onDblClick={(event) => event.preventDefault()}
      />

      {props.failed || !src ? (
        <button
          className="center-play"
          onClick={() => (props.failed ? props.onRetry(video) : props.onNeedSrc(video))}
          aria-label={props.failed ? t('common.retry') : t('a11y.play')}
        >
          {props.loadingSrc ? <Spinner size={24} /> : <Icon name={props.failed ? 'refresh' : 'play'} />}
        </button>
      ) : null}

      {src && !props.failed && paused && !holding ? (
        <div className="tap-pause" aria-hidden="true"><Icon name="play" /></div>
      ) : null}

      {holding ? (
        <div className="speed-badge" aria-hidden="true">
          <Icon name="play" size={16} />
          <span>2x</span>
        </div>
      ) : null}

      {bursts.map((burst) => (
        <div className="heart-burst" key={burst.id} style={{ left: `${burst.x}px`, top: `${burst.y}px` }}>
          <Icon name="heart" />
        </div>
      ))}

      {active && src ? <button className="icon-btn playback-toggle" onClick={togglePlay} aria-label={t(paused ? 'a11y.play' : 'a11y.pause')}><Icon name={paused ? 'play' : 'pause'} size={17} /></button> : null}
      <div className="feed-actions">
        <button className="act" onClick={() => props.onProfile(video.author || '')} aria-label={t('a11y.profile')}>
          <Avatar src={null} name={video.author} size={46} className="avatar-sm" />
        </button>
        <button className={`act ${props.liked ? 'on' : ''}`} onClick={() => props.onLike(video)} aria-label={t('a11y.like')} aria-pressed={props.liked}>
          <Icon name="heart" />
          <span className="count">{video.like_count == null ? '-' : fmtCount(video.like_count + (props.liked ? 1 : 0))}</span>
        </button>
        <button className="act" onClick={() => props.onComments(video)} aria-label={t('a11y.comment')}>
          <Icon name="comment" />
          <span className="count">{fmtCount(video.comment_count)}</span>
        </button>
        <button className="act" onClick={share} aria-label={t('a11y.share')}>
          <Icon name="share" />
        </button>
        <button className="act" onClick={() => props.onDownload(video)} aria-label={t('a11y.download')}>
          <Icon name="download" />
        </button>
        <button className={`act ${props.saved ? 'on' : ''}`} onClick={() => props.onSave(video)} aria-label={t('a11y.save')} aria-pressed={props.saved}>
          <Icon name={props.saved ? 'bookmark-filled' : 'bookmark'} />
        </button>
        <button className="act" onClick={() => props.onMore(video)} aria-label={t('a11y.more')}>
          <Icon name="more" />
        </button>
      </div>

      <div className="feed-meta">
        <button className="feed-author" onClick={() => props.onProfile(video.author || '')}>
          @{video.author || 'unknown'}
        </button>
        {video.title ? (
          <button className={`feed-caption ${expanded ? 'open' : ''}`} aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
            {video.title}
          </button>
        ) : null}
        {music ? (
          <div className="feed-music">
            <Icon name="music" />
            <div className={`marquee ${music.length > 32 ? 'animate' : ''}`}><span>{music}</span></div>
          </div>
        ) : null}
      </div>

      <div
        className="feed-progress"
        ref={seekRef}
        tabIndex={active ? 0 : -1}
        aria-valuenow={0}
        onKeyDown={(event) => {
          const el = videoRef.current;
          if (!el || !Number.isFinite(el.duration)) return;
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault(); event.stopPropagation();
          el.currentTime = event.key === 'Home' ? 0 : event.key === 'End' ? el.duration : Math.max(0, Math.min(el.duration, el.currentTime + (event.key === 'ArrowRight' ? 5 : -5)));
        }}
        onPointerDown={seek}
        onPointerMove={(event) => { if (event.buttons) seek(event); }}
        role="slider"
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span className="rail"><i ref={barRef} /></span>
      </div>
    </section>
  );
}
