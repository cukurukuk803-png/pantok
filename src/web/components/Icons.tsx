import type { JSX } from 'preact';

export type IconName =
  | 'home' | 'discover' | 'upload' | 'inbox' | 'profile' | 'heart' | 'comment' | 'share'
  | 'download' | 'more' | 'play' | 'pause' | 'mute' | 'unmute' | 'lock' | 'close' | 'back'
  | 'search' | 'verified' | 'music' | 'sticker' | 'drama' | 'settings' | 'chevron' | 'check'
  | 'globe' | 'link' | 'refresh' | 'spinner' | 'bookmark' | 'bookmark-filled' | 'clock'
  | 'flag' | 'eye-off' | 'stop' | 'book' | 'expand' | 'forward' | 'archive';

const paths: Record<IconName, JSX.Element> = {
  home: <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h5v-6h4v6h5V9.5" /></>,
  archive: <><rect x="3" y="4" width="18" height="5" rx="1.5" /><path d="M5 9v10.5A1.5 1.5 0 0 0 6.5 21h11A1.5 1.5 0 0 0 19 19.5V9" /><path d="M9.5 13h5" /></>,
  discover: <><circle cx="11" cy="11" r="7" /><path d="m16.5 16.5 4.5 4.5" /></>,
  upload: <><rect x="3" y="3" width="18" height="18" rx="5" /><path d="M12 8v8M8 12h8" /></>,
  inbox: <><path d="M4 5h16v14H4z" /><path d="M4 13h5l2 3h2l2-3h5" /></>,
  profile: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" /></>,
  heart: <path d="M20.8 5.7a5.5 5.5 0 0 0-7.8 0L12 6.7l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 22l7.8-7.5 1-1a5.5 5.5 0 0 0 0-7.8z" />,
  comment: <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H8l-5 3v-9.5A8.5 8.5 0 0 1 11.5 5h1A8.5 8.5 0 0 1 21 11.5z" />,
  share: <><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" /><path d="M16 6l-4-4-4 4" /><path d="M12 2v13" /></>,
  download: <><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></>,
  more: <><circle cx="5" cy="12" r="1.2" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.2" fill="currentColor" stroke="none" /></>,
  play: <path d="M8 5.5v13l10-6.5z" />,
  pause: <><path d="M9 5v14M15 5v14" /></>,
  mute: <><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="m17 9 4 6M21 9l-4 6" /></>,
  unmute: <><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8 8 0 0 1 0 12" /></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  back: <><path d="M19 12H5" /><path d="m11 18-6-6 6-6" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m16.5 16.5 4.5 4.5" /></>,
  verified: <><circle cx="12" cy="12" r="9" /><path d="m8.4 12 2.4 2.4 4.8-4.9" /></>,
  music: <><path d="M9 18V5l10-2v13" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></>,
  sticker: <><path d="M4 4h16v10l-6 6H4z" /><path d="M20 14h-6v6" /><path d="M8.5 11.5c.8 1.2 2.2 1.2 3 0" /></>,
  drama: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 9h18M7 5v4M17 5v4" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></>,
  chevron: <path d="m8 10 4 4 4-4" />,
  check: <path d="m5 12 4 4L19 6" />,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 3 2.5 15 0 18M12 3c-2.5 3-2.5 15 0 18" /></>,
  link: <><path d="M14 3h7v7" /><path d="M10 14 21 3" /><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5" /></>,
  refresh: <><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></>,
  spinner: <circle cx="12" cy="12" r="9" fill="none" />,
  bookmark: <path d="M6 3h12v18l-6-4.5L6 21z" />,
  'bookmark-filled': <path d="M6 3h12v18l-6-4.5L6 21z" fill="currentColor" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  flag: <><path d="M5 21V4" /><path d="M5 4h11l-2 4 2 4H5" /></>,
  'eye-off': <><path d="M3 3l18 18" /><path d="M10.6 6.2A9.8 9.8 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-3 3.6M6.3 6.3A17 17 0 0 0 3 12s4 6 9 6a9.5 9.5 0 0 0 4-.9" /></>,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
  book: <><path d="M4 4h11a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3z" /><path d="M18 7v13" /></>,
  expand: <><path d="M8 3H5a2 2 0 0 0-2 2v3" /><path d="M16 3h3a2 2 0 0 1 2 2v3" /><path d="M8 21H5a2 2 0 0 1-2-2v-3" /><path d="M16 21h3a2 2 0 0 0 2-2v-3" /></>,
  forward: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
};

export function Icon({ name, size, className = '' }: { name: IconName; size?: number; className?: string }) {
  const style = size ? { width: `${size}px`, height: `${size}px` } : undefined;
  return (
    <svg className={`ic ${className}`} style={style} viewBox="0 0 24 24" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

export function Spinner({ size = 26 }: { size?: number }) {
  return <Icon name="spinner" size={size} className="spinner" />;
}
