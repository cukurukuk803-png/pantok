import type { ComponentChildren } from 'preact';
import { useDialog } from './dialog';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { Icon, Spinner, type IconName } from './components/Icons';

export function fmtCount(value: number | null | undefined): string {
  if (value == null || value === undefined) return '-';
  const n = Number(value);
  if (!Number.isFinite(n)) return '-';
  const trim = (s: string) => s.replace(/\.0$/, '');
  if (n < 1000) return String(n);
  if (n < 1e6) return `${trim((n / 1e3).toFixed(n < 1e4 ? 1 : 0))}K`;
  if (n < 1e9) return `${trim((n / 1e6).toFixed(n < 1e7 ? 1 : 0))}M`;
  return `${trim((n / 1e9).toFixed(1))}B`;
}

export function relTime(value: string | null | undefined, lang: 'id' | 'en', t: (key: string) => string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const diff = (Date.now() - date.getTime()) / 1000;
  if (diff < 60) return t('time.now');
  if (diff < 3600) return `${Math.floor(diff / 60)}${t('time.min')}`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}${t('time.hour')}`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}${t('time.day')}`;
  if (diff < 2592000) return `${Math.floor(diff / 604800)}${t('time.week')}`;
  return date.toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function Avatar({ src, name, size = 48, className = '' }: { src?: string | null; name?: string | null; size?: number; className?: string }) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => setImgFailed(false), [src]);
  const raw = String(name || '?').replace(/^@+/, '').trim() || '?';
  const letter = raw.charAt(0).toUpperCase() || '?';
  const hue = raw.split('').reduce((sum, char) => sum + char.charCodeAt(0), 0) % 360;
  const showImg = src && !imgFailed;
  return (
    <div className={className} style={{ width: `${size}px`, height: `${size}px`, borderRadius: '999px', overflow: 'hidden', background: 'var(--bg-surface-2)', flex: `0 0 ${size}px` }}>
      {showImg ? (
        <img
          src={src}
          alt={raw}
          width={size}
          height={size}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          onError={() => setImgFailed(true)}
          loading="lazy"
        />
      ) : (
        <div
          className="avatar-fb"
          style={{ background: `linear-gradient(135deg, hsl(${hue} 58% 40%), hsl(${(hue + 46) % 360} 62% 24%))`, color: '#fff' }}
        >
          {letter}
        </div>
      )}
    </div>
  );
}

export function State({ icon = 'discover', title, sub, children }: { icon?: IconName; title: string; sub?: string; children?: ComponentChildren }) {
  return (
    <div className="state">
      <Icon name={icon} />
      <h4>{title}</h4>
      {sub ? <p>{sub}</p> : null}
      {children}
    </div>
  );
}

export function Sheet({ open, onClose, title, children, variant = '', headerRight }: {
  open: boolean;
  onClose: () => void;
  title: ComponentChildren;
  children: ComponentChildren;
  variant?: string;
  headerRight?: ComponentChildren;
}) {
  const [mounted, setMounted] = useState(open);
  const titleId = useId();
  const dialogRef = useDialog(open && mounted, onClose);
  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    const timer = setTimeout(() => setMounted(false), 240);
    return () => clearTimeout(timer);
  }, [open]);
  if (!mounted) return null;
  return (
    <div className={`sheet ${variant} ${open ? 'on' : ''}`} ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-hidden={!open} onClick={(event) => event.stopPropagation()}>
      <div className="grabber" />
      <div className="sheet-head">
        <div className="sheet-title" id={titleId}>{title}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          {headerRight}
          <button className="icon-btn plain" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        </div>
      </div>
      {children}
    </div>
  );
}

export function SkeletonGrid({ rows = 9 }: { rows?: number }) {
  return <div className="sk-grid">{Array.from({ length: rows }).map((_, index) => <div key={index} className="sk-cell skeleton" />)}</div>;
}

export function SkeletonRows({ rows = 6 }: { rows?: number }) {
  return (
    <div>
      {Array.from({ length: rows }).map((_, index) => (
        <div className="sk-row" key={index}>
          <div className="sk-avatar skeleton" />
          <div className="sk-lines">
            <div className="sk-line w40 skeleton" />
            <div className="sk-line w70 skeleton" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function LoadingInline({ label }: { label?: string }) {
  return <div className="state"><Spinner /><h4>{label || ''}</h4></div>;
}

export function useTitle(title: string): void {
  useEffect(() => {
    document.title = title;
  }, [title]);
}

export function useLongPress(callback: () => void, ms = 500) {
  const timer = useRef<number | null>(null);
  const start = () => {
    timer.current = window.setTimeout(callback, ms);
  };
  const cancel = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };
  return { onPointerDown: start, onPointerUp: cancel, onPointerLeave: cancel, onPointerCancel: cancel };
}
