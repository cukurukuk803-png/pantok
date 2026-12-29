import { useEffect, useState } from 'preact/hooks';
import { api } from '../api';
import { Icon, Spinner } from '../components/Icons';
import { Sheet } from '../ui';
import type { DownloadResponse, MediaItem } from '../types';

interface SocialSheetProps {
  open: boolean;
  t: (key: string) => string;
  onClose: () => void;
  onToast: (message: string) => void;
}

const PLATFORMS: Array<{ id: string; label: string; pattern: RegExp }> = [
  { id: 'tiktok', label: 'TikTok', pattern: /tiktok\.com|vt\.tiktok|vm\.tiktok/i },
  { id: 'instagram', label: 'Instagram', pattern: /instagram\.com|instagr\.am/i },
  { id: 'x', label: 'X', pattern: /(^|\/\/)(x|twitter)\.com/i },
  { id: 'facebook', label: 'Facebook', pattern: /facebook\.com|fb\.watch/i },
  { id: 'threads', label: 'Threads', pattern: /threads\.(net|com)/i },
  { id: 'youtube', label: 'YouTube', pattern: /youtube\.com|youtu\.be/i },
  { id: 'pinterest', label: 'Pinterest', pattern: /pinterest\.|pin\.it/i },
  { id: 'snapchat', label: 'Snapchat', pattern: /snapchat\.com/i },
];

function detect(url: string): string | null {
  const found = PLATFORMS.find((platform) => platform.pattern.test(url));
  return found ? found.id : null;
}

export function SocialSheet({ open, t, onClose, onToast }: SocialSheetProps) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [content, setContent] = useState<DownloadResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) {
      setContent(null);
      setFailed(false);
      setLoading(false);
    }
  }, [open]);

  const resolve = async () => {
    const value = url.trim();
    if (!/^https?:\/\//i.test(value)) {
      onToast(t('social.invalid'));
      return;
    }
    setLoading(true);
    setFailed(false);
    setContent(null);
    try {
      const data = await api<DownloadResponse>(`/api/download?url=${encodeURIComponent(value)}`);
      const media = (data.media || []).filter((item: MediaItem) => item.url);
      if (!media.length) throw new Error('empty');
      setContent({ ...data, media });
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const platform = detect(url);

  return (
    <Sheet open={open} onClose={onClose} title={t('social.title')}>
      <div className="sheet-body social-body">
        <p className="social-hint">{t('social.hint')}</p>
        <div className="social-input">
          <Icon name="link" size={17} />
          <input
            value={url}
            placeholder={t('social.placeholder')}
            onInput={(event) => {
              setUrl((event.currentTarget as HTMLInputElement).value);
              setFailed(false);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') resolve();
            }}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            aria-label={t('social.placeholder')}
          />
          {url ? (
            <button className="icon-btn plain" onClick={() => setUrl('')} aria-label={t('a11y.close')}>
              <Icon name="close" size={15} />
            </button>
          ) : null}
        </div>
        <div className="social-platforms">
          {PLATFORMS.slice(0, 6).map((item) => (
            <span key={item.id} className={`social-tag ${platform === item.id ? 'on' : ''}`}>{item.label}</span>
          ))}
        </div>
        <button className="btn btn-primary btn-block" onClick={resolve} disabled={loading || !url.trim()}>
          {loading ? <Spinner size={18} /> : <Icon name="download" size={18} />}
          {loading ? t('social.loading') : t('social.resolve')}
        </button>

        {failed ? (
          <p className="social-error">{t('social.failed')}</p>
        ) : null}

        {content ? (
          <div className="social-result">
            <div className="social-result-head">
              {content.thumbnail ? <img src={content.thumbnail} alt="" /> : <span className="social-thumb"><Icon name="play" /></span>}
              <div>
                <b>{content.title || t('social.untitled')}</b>
                <span>{content.creator?.name ? `@${content.creator.name}` : content.platform || t('social.unknown')}</span>
              </div>
            </div>
            <div className="social-media">
              {content.media.map((item, index) => (
                <a
                  key={`${item.url}-${index}`}
                  className="social-media-row"
                  href={item.url || '#'}
                  target="_blank"
                  rel="noreferrer noopener"
                  download
                >
                  <Icon name={item.content_type === 'audio' ? 'music' : 'download'} size={18} />
                  <div>
                    <b>{item.label || item.quality || `${item.format || 'media'} ${index + 1}`}</b>
                    <span>{[item.format, item.file_size_human].filter(Boolean).join(' · ')}</span>
                  </div>
                  <Icon name="forward" size={16} />
                </a>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
