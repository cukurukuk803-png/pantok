import { useEffect, useRef, useState } from 'preact/hooks';
import { api } from '../api';
import { Icon } from '../components/Icons';
import { MediaTile } from '../components/MediaTile';
import { Avatar, SkeletonGrid, State, fmtCount } from '../ui';
import { readStored, writeStored } from '../storage';
import type { DramaCard, SearchResponse, VideoItem } from '../types';

const SUGGESTIONS = ['travel', 'gaming', 'komedi', 'masak', 'anime', 'fotografi', 'teknologi', 'hewan'];
interface DiscoverProps {
  t: (key: string) => string; onOpenVideo: (video: VideoItem) => void;
  onOpenProfile: (username: string) => void; onOpenDrama: (drama: DramaCard) => void; onOpenSocial: () => void;
}
export function Discover({ t, onOpenVideo, onOpenProfile, onOpenDrama, onOpenSocial }: DiscoverProps) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'videos' | 'users'>('videos');
  const [result, setResult] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [trending, setTrending] = useState<VideoItem[]>([]);
  const [trendingLoading, setTrendingLoading] = useState(true);
  const [trendingError, setTrendingError] = useState(false);
  const [reload, setReload] = useState(0);
  const [recent, setRecent] = useState<string[]>(() => {
    const data = readStored<unknown>('pantok_searches', []);
    return Array.isArray(data) ? data.filter((item): item is string => typeof item === 'string').slice(0, 8) : [];
  });
  const [dramas, setDramas] = useState<DramaCard[]>([]);
  const controller = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    setTrendingLoading(true); setTrendingError(false);
    api<{ items: VideoItem[] }>('/api/trending', { signal: ctrl.signal }).then((data) => setTrending(data.items || []))
      .catch(() => { if (!ctrl.signal.aborted) setTrendingError(true); }).finally(() => { if (!ctrl.signal.aborted) setTrendingLoading(false); });
    api<{ dramas: DramaCard[] }>('/api/drama?limit=6', { signal: ctrl.signal }).then((data) => setDramas(data.dramas || [])).catch(() => undefined);
    return () => ctrl.abort();
  }, [reload]);
  useEffect(() => () => controller.current?.abort(), []);

  const search = async (value: string) => {
    const text = value.trim().slice(0, 120);
    if (!text) return;
    controller.current?.abort();
    const ctrl = new AbortController(); controller.current = ctrl;
    setQuery(text); setLoading(true); setError(false); setResult(null); setTab('videos');
    const next = [text, ...recent.filter((item) => item !== text)].slice(0, 8);
    setRecent(next); writeStored('pantok_searches', next);
    try {
      const data = await api<SearchResponse>(`/api/search?q=${encodeURIComponent(text)}&type=all&limit=30`, { signal: ctrl.signal });
      if (!ctrl.signal.aborted) setResult(data);
    } catch { if (!ctrl.signal.aborted) setError(true); }
    finally { if (!ctrl.signal.aborted) setLoading(false); }
  };
  const clear = () => { controller.current?.abort(); setQuery(''); setResult(null); setError(false); setLoading(false); input.current?.focus(); };
  const videos = result?.videos || [];
  const users = result?.users || [];

  return <div className="view page discover-page">
    <div className="discover-intro"><div className="eyebrow">{t('discover.kicker')}</div><h1>{t('discover.headline')}</h1><p>{t('discover.subtitle')}</p></div>
    <form className="searchbar" onSubmit={(event) => { event.preventDefault(); search(query); input.current?.blur(); }}>
      <Icon name="search" /><input ref={input} value={query} maxLength={120} placeholder={t('discover.placeholder')} aria-label={t('discover.placeholder')} enterKeyHint="search" onInput={(e) => setQuery(e.currentTarget.value)} />
      {query ? <button type="button" className="icon-btn plain" onClick={clear} aria-label={t('a11y.close')}><Icon name="close" size={17} /></button> : null}
      <button className="btn btn-primary btn-sm" disabled={!query.trim()}>{t('common.search')}</button>
    </form>
    {result ? <div className="tabs"><button className={`tab ${tab === 'videos' ? 'on' : ''}`} aria-pressed={tab === 'videos'} onClick={() => setTab('videos')}>{t('discover.videos')} · {videos.length}</button><button className={`tab ${tab === 'users' ? 'on' : ''}`} aria-pressed={tab === 'users'} onClick={() => setTab('users')}>{t('discover.users')} · {users.length}</button></div> : null}
    <div aria-live="polite" className="sr-only">{loading ? t('common.loading') : result ? `${result.total} ${t('common.search')}` : ''}</div>
    {loading ? <SkeletonGrid rows={8} /> : error ? <State icon="search" title={t('discover.searchError')}><button className="btn btn-ghost" onClick={() => search(query)}>{t('common.retry')}</button></State> : result ? tab === 'videos' ? videos.length ? <div className="media-grid">{videos.map((video) => <MediaTile key={video.video_id} video={video} onOpen={onOpenVideo} />)}</div> : <State icon="search" title={t('discover.emptyVideos')} /> : users.length ? <div className="user-list">{users.map((user) => {
      const handle = String(user.username || user.profile_url || '').replace(/^.*@/, '').replace(/\/.*$/, '');
      return <button className="user-row" key={handle || user.name} onClick={() => handle && onOpenProfile(handle)}><Avatar src={user.profile} name={handle || user.name} size={48} /><div className="info"><div className="name">{user.name || handle}{user.verified === 'Ya' ? <Icon name="verified" /> : null}</div><div className="handle">@{handle}</div><div className="sub">{fmtCount(user.followers)} {t('profile.followers')}</div></div><Icon name="forward" size={18} /></button>;
    })}</div> : <State icon="profile" title={t('discover.emptyUsers')} /> : <>
      {recent.length ? <div className="recent-searches"><div><span>{t('discover.recent')}</span><button className="icon-btn plain" aria-label={t('discover.clearRecent')} onClick={() => { setRecent([]); writeStored('pantok_searches', []); }}><Icon name="close" size={15} /></button></div><div className="chips">{recent.map((term) => <button key={term} className="chip" onClick={() => search(term)}><Icon name="clock" size={13} /> {term}</button>)}</div></div> : null}
      <div className="chips discover-topics">{SUGGESTIONS.map((term) => <button className="chip" key={term} onClick={() => search(term)}>#{term}</button>)}</div>
      <div className="section-title">{t('discover.trending')}</div>
      {trendingLoading ? <SkeletonGrid rows={8} /> : trendingError ? <State icon="globe" title={t('discover.searchError')}><button className="btn btn-ghost" onClick={() => setReload((n) => n + 1)}>{t('common.retry')}</button></State> : trending.length ? <div className="media-grid">{trending.map((video) => <MediaTile key={video.video_id} video={video} onOpen={onOpenVideo} />)}</div> : <State icon="discover" title={t('discover.trendingEmpty')} />}
      {dramas.length ? <><div className="section-title">{t('drama.browse')}</div><div className="drama-scroll">{dramas.map((drama) => <button className="drama-tile" key={drama.drama_id} onClick={() => onOpenDrama(drama)}><span className="drama-poster">{drama.cover_url ? <img src={drama.cover_url} alt="" loading="lazy" /> : <Icon name="drama" />}<span className="drama-ep">{drama.total_episodes || '—'} Eps</span></span><span className="drama-name">{drama.title}</span></button>)}</div></> : null}
      <button className="tools-card" onClick={onOpenSocial}><span className="tools-ic"><Icon name="download" /></span><span className="tools-copy"><b>{t('social.title')}</b><span>{t('social.hint')}</span></span><Icon name="forward" size={18} /></button>
    </>}
  </div>;
}
