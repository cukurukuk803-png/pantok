import { useEffect, useState } from 'preact/hooks';
import { api } from '../api';
import { State } from '../ui';
import { Icon, Spinner, type IconName } from '../components/Icons';
import type { Category } from '../types';

const CATEGORY_ICONS: Record<string, IconName> = {
  gaming: 'play',
  cooking: 'book',
  music: 'music',
  comedy: 'sticker',
  dance: 'music',
  sports: 'flag',
  education: 'book',
  fashion: 'bookmark',
  travel: 'globe',
  anime: 'sticker',
  beauty: 'heart',
  animals: 'heart',
  tech: 'settings',
  automotive: 'play',
  diy: 'link',
  parenting: 'heart',
  news: 'flag',
  art: 'bookmark',
  photography: 'eye-off',
  movies: 'drama',
};

interface OnboardingProps {
  t: (key: string) => string;
  categories: Category[];
  initial: string[];
  submitting: boolean;
  error: string | null;
  onSubmit: (categories: string[]) => void;
}

export function Onboarding({ t, categories, initial, submitting, error, onSubmit }: OnboardingProps) {
  const [list, setList] = useState<Category[]>(categories);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<string[]>(initial);

  useEffect(() => {
    if (list.length) return;
    let alive = true;
    setLoadError(false);
    api<{ categories: Category[] }>('/api/categories')
      .then((data) => { if (alive) { setList(data.categories || []); setLoadError(!data.categories?.length); } })
      .catch(() => { if (alive) setLoadError(true); });
    return () => { alive = false; };
  }, [list.length, retry]);

  const toggle = (id: string) => {
    setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };
  const ready = selected.length >= 3 && !submitting;

  return (
    <div className="view onboarding fade-in">
      <div className="onboard-brand">
        <div className="logo">PANTOK</div>
        <p>{t('brand.tagline')}</p>
      </div>
      <div className="onboard-head">
        <h1>{t('onboard.title')}</h1>
        <p>{t('onboard.subtitle')}</p>
      </div>
      <div className="onboard-tools">
        <span className="onboard-count">{selected.length} {t('onboard.selected')}</span>
        <div className="onboard-actions">
          <button className="link-btn" onClick={() => setSelected(list.map((item) => item.id))}>{t('onboard.selectAll')}</button>
          <button className="link-btn" onClick={() => setSelected([])}>{t('onboard.clear')}</button>
        </div>
      </div>
      <div className="cat-grid">
        {!list.length ? <div style={{ gridColumn: '1 / -1' }}>{loadError ? <State icon="globe" title={t('boot.error')}><button className="btn btn-ghost" onClick={() => setRetry((n) => n + 1)}>{t('common.retry')}</button></State> : <div className="state"><Spinner /></div>}</div> : null}
        {list.map((category) => {
          const on = selected.includes(category.id);
          return (
            <button key={category.id} className={`cat-card ${on ? 'on' : ''}`} onClick={() => toggle(category.id)} aria-pressed={on}>
              <span className="cat-check"><Icon name="check" /></span>
              <Icon name={CATEGORY_ICONS[category.id] || 'discover'} size={22} />
              <span>{category.label}</span>
            </button>
          );
        })}
      </div>
      {error ? <div className="onboard-count" style={{ color: 'var(--accent)', marginBottom: '10px' }}>{error}</div> : null}
      <div className="onboard-footer">
        <button className="btn btn-primary btn-block" disabled={!ready} onClick={() => onSubmit(selected)}>
          {submitting ? <Spinner size={18} /> : null}
          {t('onboard.start')}
        </button>
      </div>
    </div>
  );
}
