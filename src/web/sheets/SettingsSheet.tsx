import { useEffect, useState } from 'preact/hooks';
import { Sheet } from '../ui';
import { Icon } from '../components/Icons';
import type { Category } from '../types';

interface SettingsSheetProps {
  open: boolean;
  t: (key: string) => string;
  lang: 'id' | 'en';
  categories: Category[];
  selected: string[];
  autoplay: boolean;
  dataSaver: boolean;
  saving: boolean;
  reduceMotion: boolean;
  onToggleReduceMotion: () => void;
  speed: number;
  onLang: (lang: 'id' | 'en') => void;
  onSpeed: (speed: number) => void;
  onToggleAutoplay: () => void;
  onToggleDataSaver: () => void;
  onSaveCategories: (ids: string[]) => void;
  onClearHistory: () => void;
  onResetFeed: () => void;
  onClose: () => void;
}

export function SettingsSheet(props: SettingsSheetProps) {
  const { open, t, lang, categories, selected } = props;
  const [picked, setPicked] = useState<string[]>(selected);
  const [confirmClear, setConfirmClear] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPicked(selected);
      setConfirmClear(false);
      setError(null);
    }
  }, [open, selected.join(',')]);

  const toggle = (id: string) => {
    setPicked((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const save = () => {
    if (picked.length < 3) {
      setError(t('settings.min3'));
      return;
    }
    setError(null);
    props.onSaveCategories(picked);
  };

  return (
    <Sheet open={open} onClose={props.onClose} title={t('settings.title')}>
      <div className="sheet-body">
        <div className="settings-block">
          <div className="settings-label">{t('settings.language')}</div>
          <div className="seg">
            <button className={lang === 'id' ? 'on' : ''} onClick={() => props.onLang('id')}>Indonesia</button>
            <button className={lang === 'en' ? 'on' : ''} onClick={() => props.onLang('en')}>English</button>
          </div>
        </div>
        <div className="settings-block">
          <div className="toggle-row">
            <span>{t('settings.speed')}</span>
            <div className="seg-row" style={{ width: '150px' }}>
              {[1, 1.5, 2].map((value) => (
                <button key={value} className={`seg-mini ${props.speed === value ? 'on' : ''}`} onClick={() => props.onSpeed(value)}>{value}x</button>
              ))}
            </div>
          </div>
          <div className="toggle-row">
            <span>{t('settings.autoplay')}</span>
            <button className={`switch ${props.autoplay ? 'on' : ''}`} onClick={props.onToggleAutoplay} aria-pressed={props.autoplay} aria-label={t('settings.autoplay')} />
          </div>
          <div className="toggle-row">
            <span>{t('settings.dataSaver')}</span>
            <button className={`switch ${props.dataSaver ? 'on' : ''}`} onClick={props.onToggleDataSaver} aria-pressed={props.dataSaver} aria-label={t('settings.dataSaver')} />
          </div>
        </div>
        <div className="settings-block">
          <div className="toggle-row"><span>{t('settings.reduceMotion')}</span><button className={`switch ${props.reduceMotion ? 'on' : ''}`} aria-pressed={props.reduceMotion} aria-label={t('settings.reduceMotion')} onClick={props.onToggleReduceMotion} /></div>
          <div className="settings-label">{t('settings.categories')}</div>
          <div className="chips">
            {categories.map((category) => (
              <button key={category.id} className={`chip ${picked.includes(category.id) ? 'on' : ''}`} onClick={() => toggle(category.id)} aria-pressed={picked.includes(category.id)}>
                {category.label}
              </button>
            ))}
          </div>
          {error ? <div className="onboard-count" style={{ color: 'var(--accent)', marginTop: '10px' }}>{error}</div> : null}
          <button className="btn btn-primary btn-block" style={{ marginTop: '14px' }} disabled={props.saving} onClick={save}>
            {t('settings.save')}
          </button>
        </div>
        <div className="settings-block">
          <div className="settings-label">{t('settings.data')}</div>
          <button className="btn btn-ghost btn-block" style={{ marginBottom: '8px', justifyContent: 'flex-start' }} onClick={() => setConfirmClear(true)}>
            <Icon name="clock" size={18} />{t('settings.clearHistory')}
          </button>
          {confirmClear ? <div className="confirmation" role="group" aria-label={t('library.clear')}><b>{t('library.clear')}</b><p>{t('library.clearSub')}</p><div className="confirmation-actions"><button className="btn btn-ghost" onClick={() => setConfirmClear(false)}>{t('common.cancel')}</button><button className="btn btn-primary" onClick={() => { setConfirmClear(false); props.onClearHistory(); }}>{t('common.confirm')}</button></div></div> : null}
          <button className="btn btn-ghost btn-block" style={{ justifyContent: 'flex-start' }} onClick={props.onResetFeed}>
            <Icon name="refresh" size={18} />{t('settings.resetFeed')}
          </button>
        </div>
        <div className="settings-block">
          <div className="settings-label">{t('settings.about')}</div>
          <p className="muted" style={{ margin: 0, fontSize: '12px' }}>{t('settings.aboutText')}</p>
        </div>
      </div>
    </Sheet>
  );
}
