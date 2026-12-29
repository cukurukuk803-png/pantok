import { useEffect, useRef, useState } from 'preact/hooks';
import { api } from '../api';
import { useDialog } from '../dialog';
import { Icon, Spinner } from '../components/Icons';
import { State } from '../ui';
import { loadHls, type HlsInstance } from '../hls';
import type { DramaCard, Episode } from '../types';

interface EpisodeResponse {
  drama_id: string;
  title: string;
  episodes: Episode[];
}

interface ProgressEntry {
  episode: number;
  time: number;
}

function readProgress(dramaId: string): ProgressEntry | null {
  try {
    const map = JSON.parse(localStorage.getItem('pantok_drama_progress') || '{}');
    const entry = map[dramaId];
    if (!entry || typeof entry.episode !== 'number') return null;
    return { episode: entry.episode, time: Number(entry.time) || 0 };
  } catch {
    return null;
  }
}

function saveProgress(dramaId: string, episode: number, time: number): void {
  try {
    const map = JSON.parse(localStorage.getItem('pantok_drama_progress') || '{}');
    map[dramaId] = { episode, time };
    localStorage.setItem('pantok_drama_progress', JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

interface DramaViewProps {
  drama: DramaCard | null;
  t: (key: string) => string;
  onClose: () => void;
}

export function DramaView({ drama, t, onClose }: DramaViewProps) {
  const dialogRef = useDialog(Boolean(drama), onClose);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [lockedNote, setLockedNote] = useState<string | null>(null);
  const [resumeTime, setResumeTime] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const hlsRef = useRef<HlsInstance | null>(null);
  const activeRef = useRef(0);
  const episodesRef = useRef<Episode[]>([]);
  activeRef.current = active;
  episodesRef.current = episodes;

  useEffect(() => {
    if (!drama) {
      setVisible(false);
      return;
    }
    const frame = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(frame);
  }, [drama?.drama_id]);

  useEffect(() => {
    if (!drama) return;
    let alive = true;
    setLoading(true);
    setError(null);
    setEpisodes([]);
    setActive(0);
    setResumeTime(0);
    api<EpisodeResponse>(`/api/drama/${encodeURIComponent(drama.drama_id)}/episodes`)
      .then((result) => {
        if (!alive) return;
        const list = Array.isArray(result.episodes) ? result.episodes : [];
        setEpisodes(list);
        const progress = readProgress(drama.drama_id);
        const playable = (episode: Episode) => Boolean(episode.stream_url_mp4 || episode.stream_url_hls) && episode.episode_access !== 'VIP';
        let index = list.findIndex((episode, i) => playable(episode) && i === progress?.episode);
        if (index < 0) index = list.findIndex((episode) => playable(episode));
        setActive(index >= 0 ? index : 0);
        setResumeTime(index >= 0 && progress && progress.episode === index ? progress.time : 0);
      })
      .catch(() => {
        if (alive) setError(t('drama.error'));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [drama?.drama_id, t]);

  const episode = episodes[active];

  const goTo = (index: number) => {
    const next = episodesRef.current[index];
    if (!next) return;
    if (next.episode_access === 'VIP' || (!next.stream_url_mp4 && !next.stream_url_hls)) {
      setLockedNote(t('drama.vip'));
      return;
    }
    setLockedNote(null);
    setActive(index);
    setResumeTime(0);
  };

  const next = () => {
    const list = episodesRef.current;
    for (let index = activeRef.current + 1; index < list.length; index++) {
      const item = list[index];
      if (item.episode_access === 'VIP' || (!item.stream_url_mp4 && !item.stream_url_hls)) {
        setLockedNote(t('drama.vip'));
        return;
      }
      setLockedNote(null);
      setActive(index);
      setResumeTime(0);
      return;
    }
    setLockedNote(t('drama.end'));
  };

  const prev = () => {
    if (activeRef.current > 0) goTo(activeRef.current - 1);
  };

  useEffect(() => {
    const video = videoRef.current;
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    if (!video || !drama) return;
    const src = episode?.stream_url_mp4 || episode?.stream_url_hls;
    if (!src) {
      video.removeAttribute('src');
      video.load();
      return;
    }
    let alive = true;
    if (/\.m3u8/i.test(src) && !episode?.stream_url_mp4) {
      loadHls()
        .then((Hls) => {
          if (!alive || !videoRef.current) return;
          if (Hls.isSupported()) {
            const hls = new Hls({ enableWorker: true, lowLatencyMode: false });
            hls.loadSource(src);
            hls.attachMedia(videoRef.current);
            hlsRef.current = hls;
          } else {
            videoRef.current.src = src;
          }
          videoRef.current.play().catch(() => undefined);
        })
        .catch(() => {
          if (!alive || !videoRef.current) return;
          videoRef.current.src = src;
          videoRef.current.play().catch(() => undefined);
        });
    } else {
      video.src = src;
      video.play().catch(() => undefined);
    }
    return () => {
      alive = false;
      video.pause();
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [drama?.drama_id, episode?.stream_url_mp4, episode?.stream_url_hls]);

  useEffect(() => () => {
    if (hlsRef.current) hlsRef.current.destroy();
  }, []);

  useEffect(() => {
    if (!drama) return;
    return () => {
      saveProgress(drama.drama_id, activeRef.current, videoRef.current?.currentTime || 0);
    };
  }, [drama?.drama_id]);

  if (!drama) return null;

  const onLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video || !resumeTime) return;
    if (resumeTime > 2 && resumeTime < (video.duration || Infinity) - 3) {
      video.currentTime = resumeTime;
    }
    setResumeTime(0);
  };

  const onTimeUpdate = () => {
    const video = videoRef.current;
    if (!video || !drama) return;
    if (Math.floor(video.currentTime) % 5 === 0) saveProgress(drama.drama_id, activeRef.current, video.currentTime);
  };

  const fullscreen = () => {
    const stage = stageRef.current;
    if (!stage) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    else stage.requestFullscreen?.().catch(() => undefined);
  };

  return (
    <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={drama.title} className={`view drama-view ${visible ? 'on' : ''}`}>
      <div className="drama-header">
        <button className="icon-btn plain" onClick={onClose} aria-label={t('a11y.back')}><Icon name="back" /></button>
        <h2>{drama.title}</h2>
        <button className="icon-btn plain" onClick={fullscreen} aria-label={t('drama.fullscreen')}><Icon name="expand" /></button>
      </div>
      <div className="drama-stage" ref={stageRef}>
        {episode && (episode.stream_url_mp4 || episode.stream_url_hls) ? (
          <>
            <video
              ref={videoRef}
              controls
              playsInline
              poster={episode.thumbnail_url || drama.cover_url}
              onLoadedMetadata={onLoadedMetadata}
              onTimeUpdate={onTimeUpdate}
              onEnded={next}
            />
            <div className="drama-next-prev">
              <button className="icon-btn glass" onClick={prev} aria-label={t('drama.prev')}><Icon name="back" size={18} /></button>
              <span>{t('drama.episode')} {episode.episode_number || active + 1}</span>
              <button className="icon-btn glass" onClick={next} aria-label={t('drama.next')}><Icon name="forward" size={18} /></button>
            </div>
          </>
        ) : (
          <div className="state" style={{ height: '100%', justifyContent: 'center' }}>
            {loading ? <Spinner /> : <Icon name="lock" />}
            <h4>{loading ? t('drama.loading') : error || t('drama.notFound')}</h4>
          </div>
        )}
      </div>
      <div className="drama-body">
        <h1>{drama.title}</h1>
        <div className="meta-row">
          {drama.total_episodes != null ? <span><b>{drama.total_episodes}</b> {t('drama.episodes')}</span> : null}
          {drama.rating != null && drama.rating !== '' ? <span><b>★ {drama.rating}</b></span> : null}
          {drama.drama_status ? <span>{drama.drama_status}</span> : null}
        </div>
        {drama.tags?.length ? <div className="pills">{drama.tags.slice(0, 5).map((tag) => <span className="pill" key={tag}>{tag}</span>)}</div> : null}
        {drama.description ? <p className="muted" style={{ margin: 0, fontSize: '13px' }}>{drama.description}</p> : null}
        {lockedNote ? <p style={{ margin: 0, fontSize: '12px', color: 'var(--accent)' }}>{lockedNote}</p> : null}
      </div>
      <div className="episode-label">{t('drama.episodes')} · {episodes.length}</div>
      <div className="episodes">
        {loading ? <div className="episode skeleton" /> : episodes.map((item, index) => {
          const locked = item.episode_access === 'VIP' || (!item.stream_url_mp4 && !item.stream_url_hls);
          return (
            <button
              key={item.episode_id || index}
              className={`episode ${index === active ? 'on' : ''} ${locked ? 'vip' : ''}`}
              onClick={() => goTo(index)}
            >
              {item.thumbnail_url ? <img src={item.thumbnail_url} alt="" loading="lazy" /> : null}
              <span className="no">{t('drama.episode')} {item.episode_number || index + 1}</span>
              {locked ? <span className="lock"><Icon name="lock" /></span> : null}
            </button>
          );
        })}
      </div>
      {error ? <State icon="drama" title={error} /> : null}
    </div>
  );
}
