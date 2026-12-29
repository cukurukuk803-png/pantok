import { useEffect, useState } from 'preact/hooks';
import { api } from '../api';
import { useDialog } from '../dialog';
import { Icon, Spinner } from '../components/Icons';
import { fmtCount } from '../ui';
import type { DownloadResponse, VideoItem } from '../types';

interface VideoSheetProps {
  video: VideoItem | null;
  t: (key: string) => string;
  onClose: () => void;
  onComments: (video: VideoItem) => void;
  onDownload: (video: VideoItem) => void;
  onShare: (video: VideoItem) => void;
  onProfile: (username: string) => void;
}

export function VideoSheet({ video, t, onClose, onComments, onDownload, onShare, onProfile }: VideoSheetProps) {
  const dialogRef = useDialog(Boolean(video), onClose);
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setSrc(null);
    setFailed(false);
    setLoading(false);
    if (!video) return;
    if (video.play_url) {
      setSrc(video.play_url);
      return;
    }
    if (!video.video_url) return;
    let alive = true;
    setLoading(true);
    api<DownloadResponse>(`/api/download?url=${encodeURIComponent(video.video_url)}`)
      .then((content) => {
        if (!alive) return;
        const media = content.media || [];
        const pick = media.find((item) => item.content_type === 'video') || media[0];
        if (pick?.url) setSrc(pick.url);
        else setFailed(true);
      })
      .catch(() => {
        if (alive) setFailed(true);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [video?.video_id]);

  if (!video) return null;

  return (
    <div className={`modal video-modal ${video ? 'on' : ''}`} onClick={onClose}>
      <div className="modal-card" ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={video.title || t('a11y.play')} onClick={(event) => event.stopPropagation()}>
        <button className="icon-btn plain modal-close" onClick={onClose} aria-label={t('a11y.close')}>
          <Icon name="close" size={20} />
        </button>
        <div className="vm-stage">
          {src ? (
            <video src={src} controls autoPlay playsInline loop onError={() => setFailed(true)} />
          ) : (
            <div className="state" style={{ height: '100%', justifyContent: 'center' }}>
              {loading ? <Spinner /> : failed ? <Icon name="eye-off" /> : <Icon name="play" />}
              {failed ? <h4>{t('feed.playError')}</h4> : null}
            </div>
          )}
        </div>
        <div className="vm-info">
          <button className="feed-author" style={{ fontSize: '14px' }} onClick={() => { if (video.author) { onClose(); onProfile(video.author); } }}>
            @{video.author || 'unknown'}
            {video.play_count != null ? <span className="faint" style={{ marginLeft: '8px' }}>{fmtCount(video.play_count)}</span> : null}
          </button>
          {video.title ? <p className="muted" style={{ margin: '6px 0 0', fontSize: '13px' }}>{video.title}</p> : null}
          <div className="vm-actions">
            <button className="btn btn-ghost" onClick={() => { onClose(); onComments(video); }}>
              <Icon name="comment" size={18} />{fmtCount(video.comment_count)}
            </button>
            <button className="btn btn-ghost" onClick={() => { onClose(); onShare(video); }}>
              <Icon name="share" size={18} />{t('a11y.share')}
            </button>
            <button className="btn btn-ghost" onClick={() => { onClose(); onDownload(video); }}>
              <Icon name="download" size={18} />{t('a11y.download')}
            </button>
            {video.video_url ? (
              <a className="btn btn-ghost" href={video.video_url} target="_blank" rel="noreferrer">
                <Icon name="link" size={18} />TikTok
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
