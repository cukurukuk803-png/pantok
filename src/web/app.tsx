import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { ApiError, api, post } from './api';
import { detectLang, translate, type Lang } from './i18n';
import type { Category, DramaCard, FeedItem, FypResponse, VideoItem } from './types';
import { Feed, type WatchEvent } from './views/Feed';
import { Onboarding } from './views/Onboarding';
import { AppChrome, FeedContext } from './components/AppChrome';
import { addHistory, readHistory, writeStored } from './storage';
import { unlockAudio } from './audio';
import { Discover } from './views/Discover';
import { ProfileView } from './views/ProfileView';
import { Archive } from './views/Archive';
import { DramaView } from './views/DramaView';
import { DramaTab } from './views/DramaTab';
import { CommentsSheet } from './sheets/CommentsSheet';
import { DownloadSheet } from './sheets/DownloadSheet';
import { SettingsSheet } from './sheets/SettingsSheet';
import { VideoSheet } from './sheets/VideoSheet';
import { ShareSheet } from './sheets/ShareSheet';
import { SocialSheet } from './sheets/SocialSheet';
import { VideoSettingsSheet } from './sheets/VideoSettingsSheet';
import { Toast } from './components/Toast';
import { Icon, Spinner } from './components/Icons';
import { Sheet, State } from './ui';
import { prefetchComments, prefetchCommentsBulk } from './commentsCache';

type Tab = 'home' | 'discover' | 'drama' | 'archive' | 'profile';
type Bootstrap = 'loading' | 'onboard' | 'ready' | 'error';

interface SessionResponse {
  session_id: string;
  categories: string[];
  saved_ids?: string[];
  saved_items?: VideoItem[];
}

function storedArray(key: string): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function saveArray(key: string, value: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

function storedFlag(key: string, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(key);
    return value == null ? fallback : value === '1';
  } catch {
    return fallback;
  }
}

function saveFlag(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    /* ignore */
  }
}

function storedLib(): Record<string, VideoItem> {
  try {
    const value = JSON.parse(localStorage.getItem('pantok_lib') || '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, VideoItem] => {
      const [key, item] = entry;
      return item !== null && typeof item === 'object' && 'video_id' in item && item.video_id === key;
    }));
  } catch {
    return {};
  }
}

function saveLib(lib: Record<string, VideoItem>): void {
  try {
    localStorage.setItem('pantok_lib', JSON.stringify(lib));
  } catch {
    /* ignore */
  }
}

function itemKey(item: FeedItem): string {
  return (item as DramaCard).type === 'drama'
    ? `d:${(item as DramaCard).drama_id}`
    : `v:${(item as VideoItem).video_id}`;
}

export function App() {
  const [lang, setLang] = useState<Lang>(() => detectLang());
  const [bootstrap, setBootstrap] = useState<Bootstrap>('loading');
  const [categories, setCategories] = useState<Category[]>([]);
  const [session, setSession] = useState<SessionResponse | null>(null);
  const [tab, setTab] = useState<Tab>(() => {
    const route = location.hash.slice(1);
    return ['home', 'discover', 'drama', 'archive', 'profile'].includes(route) ? route as Tab : 'home';
  });
  const [bootRetry, setBootRetry] = useState(0);
  const [history, setHistory] = useState(readHistory);
  const [reduceMotion, setReduceMotion] = useState(() => storedFlag('pantok_reduce_motion', false));
  const pendingSaves = useRef(new Set<string>());
  const shellRef = useRef<HTMLDivElement>(null);

  const [submitting, setSubmitting] = useState(false);
  const [onboardError, setOnboardError] = useState<string | null>(null);
  const [savingCategories, setSavingCategories] = useState(false);

  const [items, setItems] = useState<FeedItem[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [loadingFeed, setLoadingFeed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [warming, setWarming] = useState(false);
  const [feedVersion, setFeedVersion] = useState(0);

  const [liked, setLiked] = useState<Set<string>>(() => new Set(storedArray('pantok_liked')));
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [lib, setLib] = useState<Record<string, VideoItem>>(() => storedLib());
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(storedArray('pantok_hidden')));
  const [muted, setMuted] = useState(() => storedFlag('pantok_muted', true));
  const [clean, setClean] = useState(false);
  const [autoplay, setAutoplay] = useState(() => storedFlag('pantok_autoplay', true));
  const [dataSaver, setDataSaver] = useState(() => storedFlag('pantok_data_saver', false));
  const [speed, setSpeedState] = useState(() => {
    try {
      const value = Number(localStorage.getItem('pantok_speed'));
      return [1, 1.5, 2].includes(value) ? value : 1;
    } catch {
      return 1;
    }
  });
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));

  const [commentsVideo, setCommentsVideo] = useState<VideoItem | null>(null);
  const [downloadVideo, setDownloadVideo] = useState<VideoItem | null>(null);
  const [moreVideo, setMoreVideo] = useState<VideoItem | null>(null);
  const [socialOpen, setSocialOpen] = useState(false);
  const [shareVideo, setShareVideo] = useState<VideoItem | null>(null);
  const [videoModal, setVideoModal] = useState<VideoItem | null>(null);
  const [videoSettings, setVideoSettings] = useState<VideoItem | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [drama, setDrama] = useState<DramaCard | null>(null);
  const [profileName, setProfileName] = useState<string>(() => {
    try {
      return localStorage.getItem('pantok_profile') || '';
    } catch {
      return '';
    }
  });

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const t = useCallback((key: string) => translate(lang, key), [lang]);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(null), 2400);
  }, []);

  const forceMuted = useCallback(() => setMuted(true), []);

  const toggleClean = () => {
    const next = !clean;
    setClean(next);
    setVideoSettings(null);
    showToast(next ? t('clean.on') : t('clean.off'));
  };

useEffect(() => {
    const onHash = () => {
      const route = location.hash.slice(1);
      if (['home', 'discover', 'drama', 'archive', 'profile'].includes(route)) setTab(route as Tab);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    if (location.hash !== `#${tab}`) location.hash = tab;
    document.title = `${t(tab === 'profile' ? 'library.title' : `nav.${tab}`)} · Pantok`;
  }, [tab, t]);
  useEffect(() => {
    document.documentElement.dataset.motion = reduceMotion ? 'reduced' : 'full';
    saveFlag('pantok_reduce_motion', reduceMotion);
  }, [reduceMotion]);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem('pantok_lang', lang);
    } catch {
      /* ignore */
    }
  }, [lang]);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    api<{ categories: Category[] }>('/api/categories')
      .then((data) => setCategories(data.categories || []))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let alive = true;
    setBootstrap('loading');
    (async () => {
      try {
        const data = await api<SessionResponse>('/api/user/session');
        if (!alive) return;
        setSession({ session_id: data.session_id, categories: data.categories || [], saved_ids: data.saved_ids || [] });
        setSaved(new Set(data.saved_ids || []));
        setLib((current) => {
          const next = { ...current };
          for (const video of data.saved_items || []) next[video.video_id] = video;
          saveLib(next);
          return next;
        });
        setBootstrap('ready');
      } catch (error) {
        if (!alive) return;
        setBootstrap(error instanceof ApiError && error.status === 404 ? 'onboard' : 'error');
      }
    })();
    return () => {
      alive = false;
    };
  }, [bootRetry]);

  const queueRef = useRef<WatchEvent[]>([]);
  const flushTimer = useRef<number | null>(null);
  const flushEvents = useCallback(() => {
    if (!queueRef.current.length) return;
    const events = queueRef.current.splice(0, queueRef.current.length);
    post('/api/events', { events }).catch(() => undefined);
  }, []);
  const onEvent = useCallback((event: WatchEvent) => {
    queueRef.current.push(event);
    if (flushTimer.current) window.clearTimeout(flushTimer.current);
    flushTimer.current = window.setTimeout(flushEvents, 1200);
  }, [flushEvents]);

  useEffect(() => {
    const onHide = () => {
      if (document.hidden) flushEvents();
    };
    window.addEventListener('pagehide', flushEvents);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flushEvents);
      document.removeEventListener('visibilitychange', onHide);
      flushEvents();
    };
  }, [flushEvents]);

  const pageRef = useRef(0);
  const itemsRef = useRef<FeedItem[]>([]);
  const loadingRef = useRef(false);
  const hasMoreRef = useRef(true);
  const feedController = useRef<AbortController | null>(null);
  const feedSequence = useRef(0);

  const resetFeed = useCallback(() => {
    feedController.current?.abort();
    feedSequence.current += 1;
    loadingRef.current = false;
    itemsRef.current = [];
    pageRef.current = 0;
    hasMoreRef.current = true;
    setItems([]);
    setHasMore(true);
    setFeedVersion((value) => value + 1);
  }, []);

  const loadFeed = useCallback(async (reset: boolean) => {
    if (!reset && loadingRef.current) return;
    if (reset) feedController.current?.abort();
    const controller = new AbortController(); feedController.current = controller;
    const requestId = ++feedSequence.current;
    if (!reset && !hasMoreRef.current) return;
    loadingRef.current = true;
    const nextPage = reset ? 1 : pageRef.current + 1;
    if (reset) setLoadingFeed(true);
    else setLoadingMore(true);
    try {
      const data = await api<FypResponse>(`/api/fyp?page=${nextPage}&limit=20`, { signal: controller.signal });
      if (requestId !== feedSequence.current || controller.signal.aborted) return;
      pageRef.current = nextPage;
      const merged = reset ? data.items : [...itemsRef.current, ...data.items];
      const seen = new Set<string>();
      const unique: FeedItem[] = [];
      for (const item of merged) {
        const key = itemKey(item);
        if (seen.has(key)) continue;
        seen.add(key);
        unique.push(item);
      }
      itemsRef.current = unique;
      hasMoreRef.current = Boolean(data.has_more);
      setHasMore(Boolean(data.has_more));
      setItems(unique);
      setWarming(Boolean(data.cache_warming));
      const newVideos = unique.filter((item) => (item as DramaCard).type !== 'drama') as VideoItem[];
      if (!dataSaver) {
        prefetchCommentsBulk(reset ? newVideos : data.items as VideoItem[], 3);
        if (reset) newVideos.slice(0, 1).forEach((video) => prefetchComments(video));
      }
    } catch {
      if (requestId === feedSequence.current && !controller.signal.aborted) showToast(t('feed.error'));
    } finally {
      if (requestId === feedSequence.current) {
        loadingRef.current = false;
        setLoadingFeed(false);
        setLoadingMore(false);
      }
    }
  }, [showToast, t, dataSaver]);

  useEffect(() => {
    if (bootstrap !== 'ready') return;
    if (itemsRef.current.length && feedVersion === 0) return;
    loadFeed(true);
  }, [bootstrap, feedVersion, loadFeed]);

  useEffect(() => {
    if (bootstrap !== 'ready' || itemsRef.current.length || !warming) return;
    const timer = window.setTimeout(() => loadFeed(true), 7000);
    return () => window.clearTimeout(timer);
  }, [bootstrap, warming, loadFeed, items.length]);

  const loadMore = useCallback(() => {
    if (!hasMoreRef.current || loadingRef.current) return;
    loadFeed(false);
  }, [loadFeed]);

  const startApp = async (ids: string[]) => {
    unlockAudio();
    setSubmitting(true);
    setOnboardError(null);
    try {
      const data = await post<SessionResponse>('/api/user/session', { categories: ids });
      setSession({ session_id: data.session_id, categories: data.categories || ids, saved_ids: [] });
      setSaved(new Set());
      setBootstrap('ready');
      resetFeed();
    } catch (error) {
      setOnboardError(error instanceof ApiError && error.status === 400 ? t('settings.min3') : t('feed.error'));
    } finally {
      setSubmitting(false);
    }
  };

  const saveCategories = async (ids: string[]) => {
    if (ids.length < 3) {
      showToast(t('settings.min3'));
      return;
    }
    setSavingCategories(true);
    try {
      if (session) {
        await api('/api/user/session/categories', { method: 'PUT', body: JSON.stringify({ categories: ids }) });
      } else {
        const data = await post<SessionResponse>('/api/user/session', { categories: ids });
        setSession({ session_id: data.session_id, categories: data.categories || ids, saved_ids: [] });
      }
      setSession((current) => current ? { ...current, categories: ids } : current);
      setSettingsOpen(false);
      showToast(t('settings.saved'));
      resetFeed();
    } catch {
      showToast(t('feed.error'));
    } finally {
      setSavingCategories(false);
    }
  };

  const remember = (video: VideoItem) => {
    setLib((current) => {
      const next = { ...current, [video.video_id]: video };
      const keys = Object.keys(next);
      if (keys.length > 200) {
        for (const key of keys.filter((id) => !saved.has(id) && !liked.has(id)).slice(0, keys.length - 200)) delete next[key];
      }
      saveLib(next);
      return next;
    });
  };

  const toggleLike = (video: VideoItem) => {
    const isLiked = liked.has(video.video_id);
    setLiked((current) => {
      const next = new Set(current);
      if (isLiked) next.delete(video.video_id);
      else next.add(video.video_id);
      saveArray('pantok_liked', [...next]);
      return next;
    });
    if (!isLiked) remember(video);
    onEvent({
      video_id: video.video_id,
      category: video.category || null,
      tags: video.hashtags || [],
      dwell_ms: 4000,
      replays: 0,
      liked: !isLiked,
      skipped: false,
    });
  };

  const toggleSave = async (video: VideoItem) => {
    if (pendingSaves.current.has(video.video_id)) return;
    pendingSaves.current.add(video.video_id);
    const isSaved = saved.has(video.video_id);
    try {
      await post<{ saved_ids: string[] }>('/api/user/session/saved', { video_id: video.video_id, saved: !isSaved, video });
      setSaved((current) => {
        const next = new Set(current);
        if (isSaved) next.delete(video.video_id); else next.add(video.video_id);
        return next;
      });
      if (!isSaved) remember(video);
      showToast(isSaved ? t('toast.unsaved') : t('toast.saved'));
    } catch { showToast(t('toast.saveFailed')); }
    finally { pendingSaves.current.delete(video.video_id); }
  };

  const notInterested = (video: VideoItem) => {
    setHidden((current) => {
      const next = new Set(current);
      next.add(video.video_id);
      saveArray('pantok_hidden', [...next]);
      return next;
    });
    onEvent({
      video_id: video.video_id,
      category: video.category || null,
      tags: video.hashtags || [],
      dwell_ms: 0,
      replays: 0,
      liked: false,
      skipped: true,
    });
    setMoreVideo(null);
    showToast(t('toast.notInterested'));
  };

  const setSpeed = (value: number) => {
    setSpeedState(value);
    try {
      localStorage.setItem('pantok_speed', String(value));
    } catch {
      /* ignore */
    }
  };

  const clearHistory = async () => {
    try {
      await post('/api/events/clear', {});
      queueRef.current = [];
      if (flushTimer.current) window.clearTimeout(flushTimer.current);
      setHistory([]);
      writeStored('pantok_history', []);
      setHidden(new Set());
      saveArray('pantok_hidden', []);
      resetFeed();
      showToast(t('settings.historyCleared'));
    } catch { showToast(t('feed.error')); }
  };

  const resetFeedAction = () => {
    resetFeed();
    setSettingsOpen(false);
    showToast(t('settings.resetDone'));
  };

  const openProfile = (username: string) => {
    const name = String(username || '').replace(/^@+/, '');
    if (!name) return;
    setProfileName(name);
    setTab('profile');
    try {
      localStorage.setItem('pantok_profile', name);
    } catch {
      /* ignore */
    }
  };

  const openDrama = (card: DramaCard) => {
    if (card.external && card.web_url) {
      const win = window.open(card.web_url, '_blank', 'noopener,noreferrer');
      if (!win) window.location.href = card.web_url;
      return;
    }
    setDrama(card);
  };

  const onActive = (video: VideoItem, next?: VideoItem) => {
    setHistory(addHistory(video));
    if (!dataSaver) {
      prefetchComments(video);
      if (next) prefetchComments(next);
    }
  };

  const anySheet = Boolean(commentsVideo || downloadVideo || moreVideo || shareVideo || settingsOpen || socialOpen || videoSettings);
  const closeSheets = () => {
    setCommentsVideo(null);
    setDownloadVideo(null);
    setMoreVideo(null);
    setShareVideo(null);
    setSettingsOpen(false);
    setSocialOpen(false);
    setVideoSettings(null);
  };

  useEffect(() => {
    if (shellRef.current) shellRef.current.inert = anySheet || Boolean(videoModal || drama);
  }, [anySheet, videoModal, drama]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || anySheet || videoModal || drama) return;
      if ((event.target as HTMLElement)?.closest('input, textarea, select, [contenteditable]')) return;
      event.preventDefault(); setTab('discover');
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.discover-page input')?.focus());
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [anySheet, videoModal, drama]);
  const openVideo = (video: VideoItem) => { setHistory(addHistory(video)); setVideoModal(video); };

  const savedItems = Object.values(lib).filter((video) => saved.has(video.video_id));
  const likedItems = Object.values(lib).filter((video) => liked.has(video.video_id));

  return (
    <div className={`app ${bootstrap === 'ready' ? 'app-ready' : ''} tab-${tab} ${clean ? 'clean-mode' : ''}`}>
      {!online ? <div className="offline-banner"><Icon name="globe" size={14} />{t('offline')}</div> : null}

      <div className="app-shell" ref={shellRef}>
      {bootstrap === 'error' ? <div className="view boot-state"><State icon="globe" title={t('boot.error')} sub={t('boot.errorSub')}><button className="btn btn-primary" onClick={() => setBootRetry((n) => n + 1)}>{t('common.retry')}</button></State></div> : null}
      {bootstrap === 'loading' ? (
        <div className="view feed-view">
          <div className="feed-empty"><Spinner size={30} /></div>
        </div>
      ) : null}

      {bootstrap === 'onboard' ? (
        <Onboarding
          t={t}
          categories={categories}
          initial={session?.categories || []}
          submitting={submitting}
          error={onboardError}
          onSubmit={startApp}
        />
      ) : null}

      {bootstrap === 'ready' ? (
        <>
          <AppChrome tab={tab} onTab={(next) => { if (next === 'profile') setProfileName(''); setTab(next); }} onSettings={() => setSettingsOpen(true)} onSocial={() => setSocialOpen(true)} savedCount={saved.size} online={online} t={t} />
          <main id="main-content" className="main-content" tabIndex={-1}>
          {tab === 'home' ? (
            <Feed
              lang={lang}
              t={t}
              items={items}
              loading={loadingFeed}
              loadingMore={loadingMore}
              warming={warming}
              hasMore={hasMore}
              muted={muted}
              autoplay={autoplay && !anySheet && !videoModal && !drama}
              speed={speed}
              dataSaver={dataSaver}
              clean={clean}
              onOpenVideoSettings={(video) => setVideoSettings(video)}
              liked={liked}
              saved={saved}
              hiddenIds={hidden}
              onToggleMute={() => setMuted((value) => { saveFlag('pantok_muted', !value); return !value; })}
              onAutoplayMuted={forceMuted}
              onToggleLike={toggleLike}
              onToggleSave={toggleSave}
              onLoadMore={loadMore}
              onRefresh={() => { resetFeed(); showToast(t('feed.refreshed')); }}
              onOpenComments={(video) => setCommentsVideo(video)}
              onOpenDownload={(video) => setDownloadVideo(video)}
              onOpenMore={(video) => setMoreVideo(video)}
              onOpenShare={(video) => setShareVideo(video)}
              onOpenProfile={openProfile}
              onOpenDrama={openDrama}
              onActive={onActive}
              onEvent={onEvent}
              onToast={showToast}
              onSettings={() => setSettingsOpen(true)}
            />
          ) : null}
          {tab === 'discover' ? (
            <Discover
              t={t}
              onOpenVideo={openVideo}
              onOpenProfile={openProfile}
              onOpenDrama={openDrama}
              onOpenSocial={() => setSocialOpen(true)}
            />
          ) : null}
          {tab === 'drama' ? (
            <DramaTab
              t={t}
              onOpenDrama={openDrama}
            />
          ) : null}
          {tab === 'archive' ? (
            <Archive
              t={t}
              onOpenVideo={openVideo}
              onOpenSocial={() => setSocialOpen(true)}
            />
          ) : null}
          {tab === 'profile' ? (
            <ProfileView
              t={t}
              initial={profileName}
              savedItems={savedItems}
              likedItems={likedItems}
              history={history}
              onRemoveSaved={toggleSave}
              onRemoveLiked={toggleLike}
              onOpenVideo={openVideo}
              onOpenSettings={() => setSettingsOpen(true)}
              onSearch={(name) => {
                setProfileName(name);
                try {
                  localStorage.setItem('pantok_profile', name);
                } catch {
                  /* ignore */
                }
              }}
            />
          ) : null}

          </main>
          {tab === 'home' ? <FeedContext t={t} categories={categories} selected={session?.categories || []} savedCount={saved.size} onSettings={() => setSettingsOpen(true)} onDiscover={() => setTab('discover')} onLibrary={() => { setProfileName(''); setTab('profile'); }} /> : null}
        </>
      ) : null}
      </div>

      <DramaView drama={drama} t={t} onClose={() => setDrama(null)} />

      {anySheet ? <div className="backdrop on" onClick={closeSheets} /> : null}

      <CommentsSheet
        open={Boolean(commentsVideo)}
        video={commentsVideo}
        t={t}
        onClose={() => setCommentsVideo(null)}
      />
      <DownloadSheet
        open={Boolean(downloadVideo)}
        video={downloadVideo}
        t={t}
        onClose={() => setDownloadVideo(null)}
      />
      <ShareSheet
        open={Boolean(shareVideo)}
        video={shareVideo}
        t={t}
        onClose={() => setShareVideo(null)}
        onToast={showToast}
      />
      <VideoSettingsSheet
        open={Boolean(videoSettings)}
        video={videoSettings}
        clean={clean}
        speed={speed}
        t={t}
        onToggleClean={toggleClean}
        onSpeed={setSpeed}
        onClose={() => setVideoSettings(null)}
      />
      <SettingsSheet
        open={settingsOpen}
        t={t}
        lang={lang}
        categories={categories}
        selected={session?.categories || []}
        autoplay={autoplay}
        dataSaver={dataSaver}
        speed={speed}
        saving={savingCategories}
        reduceMotion={reduceMotion}
        onToggleReduceMotion={() => setReduceMotion((value) => !value)}
        onLang={(value) => setLang(value)}
        onSpeed={setSpeed}
        onToggleAutoplay={() => setAutoplay((value) => { saveFlag('pantok_autoplay', !value); return !value; })}
        onToggleDataSaver={() => setDataSaver((value) => { saveFlag('pantok_data_saver', !value); return !value; })}
        onSaveCategories={saveCategories}
        onClearHistory={clearHistory}
        onResetFeed={resetFeedAction}
        onClose={() => setSettingsOpen(false)}
      />
      <SocialSheet
        open={socialOpen}
        t={t}
        onClose={() => setSocialOpen(false)}
        onToast={showToast}
      />
      <VideoSheet
        video={videoModal}
        t={t}
        onClose={() => setVideoModal(null)}
        onComments={(video) => setCommentsVideo(video)}
        onDownload={(video) => setDownloadVideo(video)}
        onShare={(video) => setShareVideo(video)}
        onProfile={openProfile}
      />

      <Sheet open={Boolean(moreVideo)} onClose={() => setMoreVideo(null)} title={t('more.title')} variant="tiny">
        <div className="sheet-body">
          {moreVideo ? (
            <>
              <div className="hint-row"><Icon name="play" size={16} />{t('more.speedHint')}</div>
              <div className="seg-row">
                {[1, 1.5, 2].map((value) => (
                  <button key={value} className={`seg-mini ${speed === value ? 'on' : ''}`} onClick={() => setSpeed(value)}>{value}x</button>
                ))}
              </div>
              <button className="btn btn-ghost btn-block" style={{ marginBottom: '8px', justifyContent: 'flex-start' }} onClick={() => notInterested(moreVideo)}>
                <Icon name="eye-off" size={18} />{t('more.notInterested')}
              </button>
              <button className="btn btn-ghost btn-block" style={{ marginBottom: '8px', justifyContent: 'flex-start' }} onClick={() => { toggleSave(moreVideo); setMoreVideo(null); }}>
                <Icon name={saved.has(moreVideo.video_id) ? 'bookmark-filled' : 'bookmark'} size={18} />
                {saved.has(moreVideo.video_id) ? t('more.saved') : t('more.save')}
              </button>
              <button className="btn btn-ghost btn-block" style={{ marginBottom: '8px', justifyContent: 'flex-start' }} onClick={() => { setShareVideo(moreVideo); setMoreVideo(null); }}>
                <Icon name="share" size={18} />{t('more.share')}
              </button>
              <button className="btn btn-ghost btn-block" style={{ justifyContent: 'flex-start' }} onClick={() => { if (moreVideo.video_url && /^https?:\/\//i.test(moreVideo.video_url)) window.open(moreVideo.video_url, '_blank', 'noopener,noreferrer'); setMoreVideo(null); }}>
                <Icon name="flag" size={18} />{t('more.report')}
              </button>
            </>
          ) : null}
        </div>
      </Sheet>

      <Toast message={toastMsg} />


    </div>
  );
}
