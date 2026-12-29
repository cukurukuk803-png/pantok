import { useEffect, useState } from 'preact/hooks';
import { Icon } from './Icons';
import { fmtCount } from '../ui';
import type { VideoItem } from '../types';

export function MediaTile({ video, onOpen, onRemove, removeLabel }: {
  video: VideoItem; onOpen: (video: VideoItem) => void; onRemove?: (video: VideoItem) => void; removeLabel?: string;
}) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [video.cover]);
  return <article className="media-tile">
    <button className="media-open" onClick={() => onOpen(video)} aria-label={video.title || `@${video.author || 'video'}`}>
      <span className="media-cover">
        {video.cover && !broken ? <img src={video.cover} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} /> : <span className="media-placeholder"><Icon name="play" size={32} /></span>}
        <span className="media-play"><Icon name="play" size={22} /></span>
        {video.play_count != null ? <span className="media-views"><Icon name="play" size={13} />{fmtCount(video.play_count)}</span> : null}
        {video.duration ? <span className="media-duration">{Math.floor(video.duration / 60)}:{String(Math.floor(video.duration % 60)).padStart(2, '0')}</span> : null}
      </span>
      <span className="media-title">{video.title || `@${video.author || 'video'}`}</span>
      <span className="media-author">@{video.author || 'unknown'}</span>
    </button>
    {onRemove ? <button className="media-remove icon-btn" onClick={() => onRemove(video)} aria-label={removeLabel}><Icon name="close" size={16} /></button> : null}
  </article>;
}
