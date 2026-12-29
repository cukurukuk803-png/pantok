import { Sheet } from '../ui';
import { Icon } from '../components/Icons';
import type { VideoItem } from '../types';

interface VideoSettingsSheetProps {
  open: boolean;
  video: VideoItem | null;
  clean: boolean;
  speed: number;
  t: (key: string) => string;
  onToggleClean: () => void;
  onSpeed: (speed: number) => void;
  onClose: () => void;
}

export function VideoSettingsSheet(props: VideoSettingsSheetProps) {
  const { t } = props;
  return (
    <Sheet open={props.open} onClose={props.onClose} title={t('videoSettings.title')} variant="tiny">
      <div className="sheet-body">
        <div className="video-settings-head">
          <span className="video-settings-avatar"><Icon name="play" size={18} /></span>
          <div>
            <strong>@{props.video?.author || 'unknown'}</strong>
            <small>{t('videoSettings.sub')}</small>
          </div>
        </div>

        <button className="toggle-row video-clean-row" onClick={props.onToggleClean} aria-pressed={props.clean}>
          <span className="video-clean-copy">
            <strong>{t('videoSettings.clean')}</strong>
            <small>{t('videoSettings.cleanSub')}</small>
          </span>
          <span className={`switch ${props.clean ? 'on' : ''}`} aria-hidden="true" />
        </button>

        <div className="settings-block" style={{ paddingTop: 0 }}>
          <div className="settings-label">{t('videoSettings.speed')}</div>
          <div className="seg-row">
            {[1, 1.5, 2].map((value) => (
              <button key={value} className={`seg-mini ${props.speed === value ? 'on' : ''}`} onClick={() => props.onSpeed(value)}>
                {value}x
              </button>
            ))}
          </div>
        </div>

        <p className="video-settings-hint">{t('videoSettings.hint')}</p>
      </div>
    </Sheet>
  );
}
