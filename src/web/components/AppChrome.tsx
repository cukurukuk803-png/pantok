import { Icon, type IconName } from './Icons';
import type { Category } from '../types';

export type AppTab = 'home' | 'discover' | 'drama' | 'archive' | 'profile';
export function AppChrome({ tab, onTab, onSettings, onSocial, savedCount, online, t }: {
  tab: AppTab; onTab: (tab: AppTab) => void; onSettings: () => void; onSocial: () => void;
  savedCount: number; online: boolean; t: (key: string) => string;
}) {
  const links: Array<{ id: AppTab; icon: IconName }> = [
    { id: 'home', icon: 'home' }, { id: 'discover', icon: 'discover' }, { id: 'drama', icon: 'drama' },
    { id: 'archive', icon: 'archive' }, { id: 'profile', icon: 'bookmark' },
  ];
  return <>
    <a className="skip-link" href="#main-content">{t('shell.skip')}</a>
    <aside className="sidebar">
      <button className="wordmark" onClick={() => onTab('home')} aria-label="Pantok"><span className="brand-symbol"><Icon name="play" size={23} /></span>pantok<span className="brand-period">.</span></button>
      <div className="sidebar-label">{t('shell.explore')}</div>
      <nav className="side-nav" aria-label={t('shell.navigation')}>
        {links.map(({ id, icon }) => <button key={id} className={tab === id ? 'active' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => onTab(id)}>
          <Icon name={icon} size={21} /><span>{id === 'profile' ? t('library.title') : t(`nav.${id}`)}</span>{id === 'profile' && savedCount > 0 ? <small>{savedCount}</small> : null}
        </button>)}
      </nav>
      <div className="sidebar-tools">
        <div className="sidebar-label">{t('shell.tools')}</div>
        <button onClick={onSocial}><Icon name="download" size={20} />{t('shell.downloader')}</button>
        <button onClick={onSettings}><Icon name="settings" size={20} />{t('settings.title')}</button>
      </div>
      <div className="sidebar-footer"><span className={`connection-dot ${online ? '' : 'offline'}`} />{online ? t('shell.connected') : t('offline')}<span className="version">v3.0</span></div>
    </aside>
    <nav className="nav" aria-label={t('shell.navigation')}>
      {links.map(({ id, icon }) => <button key={id} className={`nav-btn ${tab === id ? 'on' : ''}`} aria-current={tab === id ? 'page' : undefined} onClick={() => onTab(id)}><Icon name={icon} size={22} /><span>{id === 'profile' ? t('library.short') : t(`nav.${id}`)}</span><span className="dot" /></button>)}
    </nav>
  </>;
}

export function FeedContext({ categories, selected, savedCount, onSettings, onDiscover, onLibrary, t }: {
  categories: Category[]; selected: string[]; savedCount: number; onSettings: () => void; onDiscover: () => void; onLibrary: () => void; t: (key: string) => string;
}) {
  return <aside className="feed-context">
    <div className="eyebrow">{t('shell.yourSpace')}</div>
    <h1>{t('shell.feedTitle')}</h1><p>{t('shell.feedSubtitle')}</p>
    <button className="context-search" onClick={onDiscover}><Icon name="search" size={18} />{t('discover.placeholder')}<kbd>/</kbd></button>
    <div className="context-section"><div className="context-heading"><h2>{t('shell.interests')}</h2><button onClick={onSettings}>{t('shell.edit')}</button></div>
      <div className="chips">{categories.filter((c) => selected.includes(c.id)).map((c) => <button className="chip" key={c.id} onClick={onSettings}>{c.label}</button>)}</div>
    </div>
    <button className="collection-link" onClick={onLibrary}><Icon name="bookmark" size={23} /><span><b>{t('library.title')}</b><small>{savedCount} {t('library.savedCount')}</small></span><Icon name="forward" size={18} /></button>
    <div className="context-section keyboard-help"><h2>{t('shell.shortcuts')}</h2><div><span>{t('shell.next')}</span><span><kbd>↑</kbd> <kbd>↓</kbd></span></div><div><span>{t('shell.pause')}</span><kbd>Space</kbd></div><div><span>{t('shell.sound')}</span><kbd>M</kbd></div><div><span>{t('a11y.like')}</span><kbd>L</kbd></div></div>
    <p className="context-footnote">{t('shell.localNote')}</p>
  </aside>;
}
