import { useEffect, useState } from 'preact/hooks';
import { api } from '../api';
import { Icon, Spinner } from '../components/Icons';
import { Sheet, State } from '../ui';
import type { DownloadResponse, VideoItem } from '../types';

const cache = new Map<string, DownloadResponse>();

interface DownloadSheetProps {
  open: boolean;
  video: VideoItem | null;
  t: (key: string) => string;
  onClose: () => void;
}

export function DownloadSheet({ open, video, t, onClose }: DownloadSheetProps) {
  const [data, setData] = useState<DownloadResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open || !video?.video_url) return;
    const key = video.video_id;
    const cached = cache.get(key);
    if (cached && attempt === 0) {
      setData(cached);
      setError(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    api<DownloadResponse>(`/api/download?url=${encodeURIComponent(video.video_url)}`)
      .then((result) => {
        if (!alive) return;
        cache.set(key, result);
        setData(result);
      })
      .catch(() => {
        if (alive) setError(t('download.error'));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, attempt, video?.video_id, video?.video_url, t]);

  const media = (data?.media || []).slice().sort((a, b) => (b.file_size_bytes || 0) - (a.file_size_bytes || 0));

  return (
    <Sheet open={open} onClose={onClose} title={t('download.title')} variant="short">
      <div className="sheet-body">
        {loading ? (
          <State icon="download" title={t('download.loading')}><Spinner /></State>
        ) : error ? (
          <State icon="download" title={error}>
            <button className="btn btn-ghost" onClick={() => { setAttempt((value) => value + 1); }}>{t('download.retry')}</button>
          </State>
        ) : !media.length ? (
          <State icon="download" title={t('download.empty')} />
        ) : (
          <div className="dl-list">
            {data?.title ? <div className="sticker-stats" style={{ paddingTop: 0 }}>{data.title}</div> : null}
            {media.map((item, index) => (
              <a className="dl-row" key={`${item.url}-${index}`} href={item.url} target="_blank" rel="noreferrer">
                <div className="lead"><Icon name={item.content_type === 'audio' ? 'music' : 'play'} /></div>
                <div className="info">
                  <div className="name">{item.quality || item.label || `Format ${index + 1}`}</div>
                  <div className="sub">{item.format.toUpperCase()} · {item.file_size_human || t('download.unknownSize')}</div>
                </div>
                <div className="go"><Icon name="download" /></div>
              </a>
            ))}
          </div>
        )}
      </div>
    </Sheet>
  );
}
