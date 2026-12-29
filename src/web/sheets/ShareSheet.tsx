import { Sheet } from '../ui';
import { Icon } from '../components/Icons';
import type { VideoItem } from '../types';

interface ShareSheetProps {
  open: boolean;
  video: VideoItem | null;
  t: (key: string) => string;
  onClose: () => void;
  onToast: (message: string) => void;
}

export function ShareSheet(props: ShareSheetProps) {
  const { video, t, open, onClose } = props;
  const url = video?.video_url || '';
  const title = video?.title || '@' + (video?.author || 'pantok');

  const fallbackCopy = () => {
    const area = document.createElement('textarea');
    area.value = url;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      if (!fallbackCopy()) {
        props.onToast(t('share.copyFailed'));
        return;
      }
    }
    props.onToast(t('share.copied'));
    onClose();
  };

  const native = async () => {
    if (!navigator.share) {
      copy();
      return;
    }
    try {
      await navigator.share({ title, text: title, url });
      onClose();
    } catch {
      /* cancelled */
    }
  };

  const openLink = (href: string) => {
    window.open(href, '_blank', 'noopener,noreferrer');
    onClose();
  };

  const targets = [
    { id: 'native', label: t('share.native'), icon: 'share' as const, run: native },
    { id: 'copy', label: t('share.copy'), icon: 'link' as const, run: copy },
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      icon: 'comment' as const,
      run: () => openLink(`https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`),
    },
    {
      id: 'telegram',
      label: 'Telegram',
      icon: 'globe' as const,
      run: () => openLink(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`),
    },
    {
      id: 'x',
      label: 'X',
      icon: 'share' as const,
      run: () => openLink(`https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`),
    },
    {
      id: 'facebook',
      label: 'Facebook',
      icon: 'globe' as const,
      run: () => openLink(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`),
    },
    {
      id: 'tiktok',
      label: 'TikTok',
      icon: 'drama' as const,
      run: () => openLink(url),
    },
  ];

  return (
    <Sheet open={open} onClose={onClose} title={t('share.title')}>
      <div className="sheet-body">
        <div className="share-preview">
          <div className="share-thumb">{video?.cover ? <img src={video.cover} alt="" /> : <Icon name="drama" />}</div>
          <div>
            <div className="share-title">{title}</div>
            <div className="muted" style={{ fontSize: '12px' }}>@{video?.author || 'unknown'}</div>
          </div>
        </div>
        <div className="share-grid">
          {targets.map((target) => (
            <button className="share-item" key={target.id} onClick={target.run}>
              <span className="share-ic"><Icon name={target.icon} /></span>
              <span>{target.label}</span>
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
