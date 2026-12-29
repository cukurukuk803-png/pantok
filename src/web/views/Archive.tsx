import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { api } from '../api';
import { MediaTile } from '../components/MediaTile';
import { Icon, Spinner } from '../components/Icons';
import { SkeletonGrid, State, fmtCount } from '../ui';
import type { VideoItem } from '../types';

interface ArchiveItem extends VideoItem {
  comments_ready?: boolean;
}

function ThumbImage({ src }: { src: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) {
    return (
      <span className="thumb-fallback">
        <Icon name="play" />
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setBroken(true)}
      {...({ referrerpolicy: 'no-referrer' } as Record<string, string>)}
    />
  );
}

interface ArchiveStats {
  total: number;
  comments: number;
  last_scan: string | null;
  categories: Array<{ id: string; label: string; count: number }>;
}

interface ArchiveResponse {
  items: ArchiveItem[];
  total: number;
  page: number;
  limit: number;
  has_more: boolean;
  stats: ArchiveStats;
}

interface ArchiveProps {
  t: (key: string) => string;
  onOpenVideo: (video: VideoItem) => void;
  onOpenSocial: () => void;
}

function duration(value?: number | null): string {
  if (!value || value <= 0) return '';
  const total = Math.round(value);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function Archive({ t, onOpenVideo, onOpenSocial }: ArchiveProps) {
  const [items, setItems] = useState<ArchiveItem[]>([]);
  const [stats, setStats] = useState<ArchiveStats | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState<'fresh' | 'popular' | 'played'>('fresh');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const page = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const seq = useRef(0);
  const sentinel = useRef<HTMLDivElement>(null);
  const loadingRef = useRef(false);

  const load = useCallback(async (reset: boolean) => {
    if (!reset && loadingRef.current) return;
    if (reset) controller.current?.abort();
    const ctrl = new AbortController(); controller.current = ctrl;
    loadingRef.current = true;
    const id = ++seq.current;
    const nextPage = reset ? 1 : page.current + 1;
    setError(false);
    if (reset) setLoading(true); else setLoadingMore(true);
    try {
      const params = new URLSearchParams({ page: String(nextPage), limit: '24', sort });
      if (query.trim()) params.set('q', query.trim());
      if (category) params.set('category', category);
      const data = await api<ArchiveResponse>(`/api/archive?${params}`, { signal: ctrl.signal });
      if (id !== seq.current || ctrl.signal.aborted) return;
      page.current = nextPage;
      setStats(data.stats); setHasMore(data.has_more);
      setItems((current) => {
        const merged = reset ? data.items : [...current, ...data.items];
        return [...new Map(merged.map((item) => [item.video_id, item])).values()];
      });
    } catch { if (id === seq.current && !ctrl.signal.aborted) setError(true); }
    finally {
      if (id === seq.current) { loadingRef.current = false; setLoading(false); setLoadingMore(false); }
    }
  }, [query, category, sort]);

  useEffect(() => {
    controller.current?.abort();
    seq.current += 1;
    loadingRef.current = false;
    setLoading(true);
    const timeout = window.setTimeout(() => load(true), query ? 300 : 0);
    return () => { window.clearTimeout(timeout); controller.current?.abort(); };
  }, [load]);

  useEffect(() => {
    const node = sentinel.current;
    if (!node || loading || error) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting) && hasMore && !loadingRef.current) load(false);
    }, { rootMargin: '160px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, load, loading, items.length, error]);

  const chips = stats?.categories.filter((item) => item.count > 0) || [];

  return (
    <div className="view page archive-view">
      <div className="page-header archive-head">
        <div>
          <h1 className="page-title">{t('nav.archive')}</h1>
          <div className="archive-counters">
            <span><b>{fmtCount(stats?.total)}</b> {t('archive.videos')}</span>
            <span><b>{fmtCount(stats?.comments)}</b> {t('archive.comments')}</span>
          </div>
        </div>
        <button className="icon-btn" onClick={onOpenSocial} aria-label={t('social.open')}>
          <Icon name="link" size={19} />
        </button>
      </div>

      <div className="archive-tools">
        <label className="searchbar compact">
          <Icon name="search" />
          <input
            value={query}
            placeholder={t('archive.search')}
            onInput={(event) => setQuery((event.currentTarget as HTMLInputElement).value)}
            aria-label={t('archive.search')}
          />
          {query ? (
            <button className="icon-btn plain" onClick={() => setQuery('')} aria-label={t('a11y.close')}>
              <Icon name="close" size={15} />
            </button>
          ) : null}
        </label>
        <div className="seg-row archive-sort">
          <button className={`seg-mini ${sort === 'fresh' ? 'on' : ''}`} onClick={() => setSort('fresh')}>{t('archive.sortFresh')}</button>
          <button className={`seg-mini ${sort === 'popular' ? 'on' : ''}`} onClick={() => setSort('popular')}>{t('archive.sortPopular')}</button>
          <button className={`seg-mini ${sort === 'played' ? 'on' : ''}`} onClick={() => setSort('played')}>{t('archive.sortPlayed')}</button>
        </div>
      </div>

      {chips.length ? (
        <div className="chips archive-chips">
          <button className={`chip ${category === '' ? 'on' : ''}`} onClick={() => setCategory('')}>{t('archive.all')}</button>
          {chips.map((item) => (
            <button
              key={item.id}
              className={`chip ${category === item.id ? 'on' : ''}`}
              onClick={() => setCategory(category === item.id ? '' : item.id)}
            >
              {item.label}
              <span className="chip-count">{fmtCount(item.count)}</span>
            </button>
          ))}
        </div>
      ) : null}

      {loading ? (
        <SkeletonGrid rows={9} />
      ) : error && !items.length ? (
        <State icon="archive" title={t('archive.error')}>
          <button className="btn btn-ghost" onClick={() => load(true)}>{t('common.retry')}</button>
        </State>
      ) : items.length ? (
        <>
          <div className="media-grid archive-grid">
            {items.map((video) => <MediaTile key={video.video_id} video={video} onOpen={onOpenVideo} />)}
          </div>
          {error ? <State title={t('archive.error')}><button className="btn btn-ghost" onClick={() => load(false)}>{t('common.retry')}</button></State> : null}
          <div ref={sentinel} className="archive-sentinel">
            {loadingMore ? <Spinner size={22} /> : hasMore && !error ? <button className="btn btn-ghost" onClick={() => load(false)}>{t('common.more')}</button> : !hasMore && items.length ? <span>{t('archive.end')}</span> : null}
          </div>
        </>
      ) : (
        <State icon="archive" title={t('archive.empty')} sub={t('archive.emptySub')}>
          <button className="btn btn-ghost" onClick={onOpenSocial}><Icon name="link" size={16} />{t('social.open')}</button>
        </State>
      )}
    </div>
  );
}
