import { useEffect, useRef, useState } from 'preact/hooks';
import { api } from '../api';
import { Icon, Spinner } from '../components/Icons';
import { SkeletonGrid, State } from '../ui';
import type { DramaCard } from '../types';

interface DramaTabProps {
  t: (key: string) => string;
  onOpenDrama: (drama: DramaCard) => void;
}

interface DramaResponse {
  page: number;
  limit: number;
  total: number;
  has_more: boolean;
  dramas: DramaCard[];
}

interface ProgressMap {
  [dramaId: string]: {
    episode: number;
    time: number;
  };
}

function getProgressMap(): ProgressMap {
  try {
    const value = JSON.parse(localStorage.getItem('pantok_drama_progress') || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function DramaTab({ t, onOpenDrama }: DramaTabProps) {
  const [dramas, setDramas] = useState<DramaCard[]>([]);
  const [categories, setCategories] = useState<Array<{ name: string; count: number }>>([]);
  const [activeCategory, setActiveCategory] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [progressMap, setProgressMap] = useState<ProgressMap>(() => getProgressMap());
  const controller = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    api<{ categories: Array<{ name: string; count: number }> }>('/api/drama/categories')
      .then((data) => {
        if (alive) setCategories(data.categories || []);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const loadDramas = async (targetPage: number, cat: string, query: string, reset = false) => {
    if (reset) controller.current?.abort();
    const ctrl = new AbortController(); controller.current = ctrl;
    const id = ++sequence.current;
    setError(false);
    if (reset) {
      setLoading(true);
    } else {
      setLoadingMore(true);
    }

    try {
      const q = query.trim() ? `&q=${encodeURIComponent(query.trim())}` : '';
      const c = cat ? `&category=${encodeURIComponent(cat)}` : '';
      const res = await api<DramaResponse>(`/api/drama?page=${targetPage}&limit=24${c}${q}`, { signal: ctrl.signal });
      if (id !== sequence.current || ctrl.signal.aborted) return;

      setHasMore(Boolean(res.has_more));
      setPage(targetPage);
      if (reset) {
        setDramas(res.dramas || []);
      } else {
        setDramas((prev) => {
          const ids = new Set(prev.map((d) => d.drama_id));
          const unique = (res.dramas || []).filter((d) => !ids.has(d.drama_id));
          return [...prev, ...unique];
        });
      }
    } catch {
      if (id === sequence.current && !ctrl.signal.aborted) setError(true);
    } finally {
      if (id === sequence.current) { setLoading(false); setLoadingMore(false); }
    }
  };

  useEffect(() => {
    controller.current?.abort(); sequence.current += 1;
    setLoading(true);
    setProgressMap(getProgressMap());
    const timer = window.setTimeout(() => loadDramas(1, activeCategory, searchQuery, true), searchQuery ? 300 : 0);
    return () => { window.clearTimeout(timer); controller.current?.abort(); };
  }, [activeCategory, searchQuery]);

  const handleSearchInput = (value: string) => setSearchQuery(value);

  const handleLoadMore = () => {
    if (!loadingMore && hasMore) {
      loadDramas(page + 1, activeCategory, searchQuery, false);
    }
  };

  const featuredDrama = dramas.length > 0 ? dramas[0] : null;
  const gridDramas = featuredDrama && !searchQuery && !activeCategory ? dramas.slice(1) : dramas;

  const continueDramas = dramas.filter((d) => progressMap[d.drama_id] != null);

  return (
    <div className="view page drama-tab-view">
      <div className="page-header">
        <h1 className="page-title">{t('nav.drama')}</h1>
      </div>

      <div className="searchbar" style={{ marginTop: '4px' }}>
        <Icon name="search" />
        <input
          value={searchQuery}
          placeholder={t('drama.searchPlaceholder') || 'Cari judul, genre, atau tagar...'}
          onInput={(e) => handleSearchInput((e.currentTarget as HTMLInputElement).value)}
          enterKeyHint="search"
          aria-label={t('nav.drama')}
        />
        {searchQuery ? (
          <button
            type="button"
            className="icon-btn plain"
            onClick={() => handleSearchInput('')}
            aria-label={t('common.close')}
          >
            <Icon name="close" size={16} />
          </button>
        ) : null}
      </div>

      {categories.length > 0 ? (
        <div className="chips" style={{ padding: '0 16px 12px', flexWrap: 'nowrap', overflowX: 'auto' }}>
          <button
            className={`chip ${activeCategory === '' ? 'on' : ''}`}
            onClick={() => setActiveCategory('')}
          >
            {t('drama.all')}
          </button>
          {categories.slice(0, 14).map((cat) => (
            <button
              key={cat.name}
              className={`chip ${activeCategory === cat.name ? 'on' : ''}`}
              onClick={() => setActiveCategory(cat.name)}
            >
              {cat.name}
            </button>
          ))}
        </div>
      ) : null}

      {/* Featured Drama Hero */}
      {!searchQuery && !activeCategory && featuredDrama && !loading ? (
        <div className="drama-featured-banner">
          <div className="drama-featured-cover">
            {featuredDrama.cover_url ? (
              <img src={featuredDrama.cover_url} alt={featuredDrama.title} loading="eager" />
            ) : null}
            <div className="drama-featured-shade" />
          </div>
          <div className="drama-featured-content">
            <span className="drama-badge">
              <Icon name="drama" size={14} />
              <span>{t('drama.featured') || 'Drama Pilihan'}</span>
            </span>
            <h2 className="drama-featured-title">{featuredDrama.title}</h2>
            {featuredDrama.description ? (
              <p className="drama-featured-desc">{featuredDrama.description}</p>
            ) : null}
            <div className="drama-featured-meta">
              {featuredDrama.total_episodes ? (
                <span>{featuredDrama.total_episodes} {t('drama.episodesCount') || 'Eps'}</span>
              ) : null}
              {featuredDrama.genre ? <span>· {featuredDrama.genre}</span> : null}
              {featuredDrama.rating ? <span>· ★ {featuredDrama.rating}</span> : null}
            </div>
            <button onClick={() => onOpenDrama(featuredDrama)} className="btn btn-primary btn-sm" style={{ marginTop: '8px', alignSelf: 'flex-start' }}>
              <Icon name="play" size={16} />
              <span>{t('drama.watch')}</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Continue Watching Section */}
      {!searchQuery && continueDramas.length > 0 ? (
        <div style={{ marginBottom: '16px' }}>
          <div className="section-title">{t('drama.continue') || 'Lanjutkan Menonton'}</div>
          <div className="drama-scroll">
            {continueDramas.map((item) => {
              const prog = progressMap[item.drama_id];
              return (
                <button
                  className="drama-tile"
                  key={`continue-${item.drama_id}`}
                  onClick={() => onOpenDrama(item)}
                >
                  <span className="drama-poster">
                    {item.cover_url ? <img src={item.cover_url} alt="" loading="lazy" /> : <Icon name="drama" />}
                    <span className="drama-ep" style={{ background: 'var(--accent)' }}>
                      Ep {(prog?.episode ?? 0) + 1}
                    </span>
                  </span>
                  <span className="drama-name">{item.title}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Main Drama Catalog */}
      <div className="section-title">
        {searchQuery ? `${t('common.search')}: "${searchQuery}"` : activeCategory || (t('drama.popular') || 'Drama Populer')}
      </div>

      {loading ? (
        <SkeletonGrid rows={6} />
      ) : error ? (
        <State icon="drama" title={t('drama.error')}><button className="btn btn-ghost" onClick={() => loadDramas(1, activeCategory, searchQuery, true)}>{t('common.retry')}</button></State>
      ) : gridDramas.length === 0 && !featuredDrama ? (
        <State icon="drama" title={t('drama.empty')} />
      ) : (
        <>
          <div className="drama-catalog-grid">
            {gridDramas.map((item) => (
              <button
                className="drama-card-tile"
                key={item.drama_id}
                onClick={() => onOpenDrama(item)}
              >
                <div className="drama-poster-wrap">
                  {item.cover_url ? (
                    <img src={item.cover_url} alt="" loading="lazy" />
                  ) : (
                    <div className="drama-poster-fb"><Icon name="drama" /></div>
                  )}
                  {item.external && item.source_label ? (
                    <span className="drama-src">{item.source_label}</span>
                  ) : null}
                  <span className="drama-ep">{item.total_episodes || '?'} Eps</span>
                  <div className="drama-play-overlay">
                    <Icon name="play" size={24} />
                  </div>
                </div>
                <div className="drama-card-info">
                  <div className="drama-card-title">{item.title}</div>
                  <div className="drama-card-meta">
                    {item.rating ? (
                      <span className="drama-card-rating">★ {item.rating}</span>
                    ) : (
                      <span>Drama</span>
                    )}
                    {item.category_name ? <span className="drama-card-cat">{item.category_name}</span> : null}
                  </div>
                </div>
              </button>
            ))}
          </div>

          {hasMore ? (
            <div style={{ padding: '16px', textAlign: 'center' }}>
              <button
                className="btn btn-ghost btn-block"
                onClick={handleLoadMore}
                disabled={loadingMore}
              >
                {loadingMore ? <Spinner size={20} /> : t('common.more')}
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
