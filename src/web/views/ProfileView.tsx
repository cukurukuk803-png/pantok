import { useEffect, useMemo, useState } from 'preact/hooks';
import { api } from '../api';
import { Icon, Spinner } from '../components/Icons';
import { MediaTile } from '../components/MediaTile';
import { Avatar, fmtCount, State } from '../ui';
import { exportLibrary, type WatchedVideo } from '../storage';
import type { ProfileResponse, VideoItem } from '../types';

interface ProfileViewProps {
  t: (key: string) => string; initial: string; savedItems: VideoItem[]; likedItems: VideoItem[];
  history: WatchedVideo[]; onOpenVideo: (video: VideoItem) => void; onOpenSettings?: () => void;
  onSearch: (name: string) => void; onRemoveSaved: (video: VideoItem) => void; onRemoveLiked: (video: VideoItem) => void;
}

export function ProfileView({ t, initial, savedItems, likedItems, history, onOpenVideo, onOpenSettings, onSearch, onRemoveSaved, onRemoveLiked }: ProfileViewProps) {
  const [name, setName] = useState(initial);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [tab, setTab] = useState<'saved' | 'liked' | 'history' | 'creator'>(initial ? 'creator' : 'saved');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('recent');

  useEffect(() => {
    setName(initial);
    if (!initial) return;
    const controller = new AbortController();
    setTab('creator'); setLoading(true); setError(false); setProfile(null);
    api<ProfileResponse>(`/api/profile?username=${encodeURIComponent(initial)}`, { signal: controller.signal })
      .then(setProfile).catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [initial, retry]);

  const list = useMemo(() => {
    const source = tab === 'saved' ? [...savedItems].reverse() : tab === 'liked' ? [...likedItems].reverse() : history.map((item) => item.video);
    const term = query.trim().toLocaleLowerCase();
    const filtered = source.filter((video) => `${video.title || ''} ${video.author || ''}`.toLocaleLowerCase().includes(term));
    return sort === 'az' ? filtered.sort((a, b) => (a.title || '').localeCompare(b.title || '')) : filtered;
  }, [savedItems, likedItems, history, tab, query, sort]);

  return <div className="view page library-page">
    <header className="page-header"><div><div className="eyebrow">{t('library.guest')}</div><h1 className="page-title">{t('library.title')}</h1></div><button className="icon-btn" onClick={onOpenSettings} aria-label={t('a11y.settings')}><Icon name="settings" /></button></header>
    <div className="library-intro"><p>{t('library.subtitle')}</p><button className="btn btn-ghost btn-sm" onClick={() => exportLibrary(savedItems, likedItems, history)}><Icon name="download" size={17} />{t('library.export')}</button></div>
    <div className="library-stats">
      <button onClick={() => setTab('saved')}><Icon name="bookmark" /><b>{savedItems.length}</b><span>{t('profile.tabSaved')}</span></button>
      <button onClick={() => setTab('liked')}><Icon name="heart" /><b>{likedItems.length}</b><span>{t('profile.tabLiked')}</span></button>
      <button onClick={() => setTab('history')}><Icon name="clock" /><b>{history.length}</b><span>{t('library.history')}</span></button>
    </div>
    <div className="tabs library-tabs">
      {(['saved', 'liked', 'history', 'creator'] as const).map((key) => <button key={key} className={`tab ${tab === key ? 'on' : ''}`} aria-pressed={tab === key} onClick={() => setTab(key)}>{key === 'saved' ? t('profile.tabSaved') : key === 'liked' ? t('profile.tabLiked') : key === 'history' ? t('library.history') : t('library.creator')}</button>)}
    </div>
    {tab === 'creator' ? <div className="creator-panel">
      <form className="searchbar" onSubmit={(event) => { event.preventDefault(); const clean = name.trim().replace(/^@+/, ''); if (clean) { onSearch(clean); if (clean === initial) setRetry((value) => value + 1); } }}>
        <Icon name="profile" size={19} /><input value={name} aria-label={t('library.creator')} placeholder="@username" onInput={(e) => setName(e.currentTarget.value)} maxLength={60} />
        <button className="btn btn-primary btn-sm" disabled={!name.trim() || loading}>{t('common.search')}</button>
      </form>
      {loading ? <State title={t('common.loading')}><Spinner /></State> : error ? <State title={t('profile.error')}><button className="btn btn-ghost" onClick={() => setRetry((value) => value + 1)}>{t('common.retry')}</button></State> : profile ? <div className="creator-result fade-in">
        <div className="profile-card"><Avatar src={profile.avatar} name={profile.nickname || profile.username} size={72} /><div><h2>{profile.nickname || profile.username} {profile.verified ? <Icon name="verified" size={18} /> : null}</h2><span className="muted">@{profile.username} · TikTok</span></div></div>
        {profile.bio ? <p>{profile.bio}</p> : null}
        <div className="stat-grid">{(['followers', 'following', 'likes', 'videos'] as const).map((key) => <div key={key}><b>{fmtCount(profile[key])}</b><span>{t(`profile.${key}`)}</span></div>)}</div>
        {profile.analytics ? <div className="settings-block"><h3>{t('profile.analytics')}</h3><div className="kv"><span>{t('profile.engagement')}</span><b>{profile.analytics.engagementRate || '—'}</b></div><div className="kv"><span>{t('profile.avgLikes')}</span><b>{fmtCount(profile.analytics.avgLikesPerVideo)}</b></div><div className="kv"><span>{t('profile.region')}</span><b>{profile.analytics.region || '—'}</b></div></div> : null}
        {profile.profile_url && /^https?:\/\//i.test(profile.profile_url) ? <a className="btn btn-ghost" href={profile.profile_url} target="_blank" rel="noreferrer"><Icon name="link" size={17} />TikTok</a> : null}
      </div> : <State icon="profile" title={t('library.creator')} sub="TikTok · @username" />}
    </div> : <>
      <div className="library-filters"><label className="searchbar compact"><Icon name="search" size={18} /><input value={query} onInput={(e) => setQuery(e.currentTarget.value)} placeholder={t('library.search')} aria-label={t('library.search')} /></label><select aria-label={t('archive.sortFresh')} value={sort} onChange={(e) => setSort(e.currentTarget.value)}><option value="recent">{t('library.latest')}</option><option value="az">{t('library.az')}</option></select></div>
      {list.length ? <div className="media-grid">{list.map((video) => <MediaTile key={video.video_id} video={video} onOpen={onOpenVideo} onRemove={tab === 'saved' ? onRemoveSaved : tab === 'liked' ? onRemoveLiked : undefined} removeLabel={t('library.remove')} />)}</div> : <State icon={tab === 'history' ? 'clock' : 'bookmark'} title={t(query ? 'library.noResults' : 'library.empty')} sub={t(query ? 'library.noResultsSub' : 'library.emptySub')} />}
    </>}
  </div>;
}
