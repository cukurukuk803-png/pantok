import { useEffect, useMemo, useState } from 'preact/hooks';
import { api } from '../api';
import { Icon, Spinner } from '../components/Icons';
import { Avatar, Sheet, State } from '../ui';
import type { CommentItem, CommentsResponse, StickersResponse, VideoItem } from '../types';
import { cachedComments, loadComments } from '../commentsCache';

const stickersCache = new Map<string, StickersResponse>();

interface CommentsSheetProps {
  open: boolean;
  video: VideoItem | null;
  t: (key: string) => string;
  onClose: () => void;
}

export function CommentsSheet({ open, video, t, onClose }: CommentsSheetProps) {
  const [tab, setTab] = useState<'comments' | 'stickers'>('comments');
  const [data, setData] = useState<CommentsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stickers, setStickers] = useState<StickersResponse | null>(null);
  const [stickersLoading, setStickersLoading] = useState(false);
  const [stickersError, setStickersError] = useState<string | null>(null);
  const [repliesLoading, setRepliesLoading] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const url = video?.video_url || '';

  useEffect(() => {
    if (!open || !url) return;
    const key = String(video?.video_id || url);
    const cached = cachedComments(video);
    if (cached) {
      setData(cached);
      setError(null);
      setStickers(stickersCache.get(key) || null);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    setData(null);
    setStickers(stickersCache.get(key) || null);
    loadComments(video as VideoItem)
      .then((result) => {
        if (!alive) return;
        setData(result);
      })
      .catch(() => {
        if (alive) setError(t('comments.error'));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, url, video?.video_id, t]);

  const loadStickers = () => {
    if (!url) return;
    const key = String(video?.video_id || url);
    const cached = stickersCache.get(key);
    if (cached) {
      setStickers(cached);
      return;
    }
    if (stickersLoading) return;
    setStickersLoading(true);
    setStickersError(null);
    api<StickersResponse>(`/api/stickers?url=${encodeURIComponent(url)}`)
      .then((result) => {
        stickersCache.set(key, result);
        setStickers(result);
      })
      .catch(() => setStickersError(t('comments.error')))
      .finally(() => setStickersLoading(false));
  };

  useEffect(() => {
    if (open && tab === 'stickers') loadStickers();
  }, [open, tab]);

  const loadReplies = async (comment: CommentItem) => {
    if (!url || !comment.comment_id) return;
    const key = comment.comment_id;
    setRepliesLoading((current) => ({ ...current, [key]: true }));
    try {
      const result = await loadComments(video as VideoItem, { replies: true });
      const found = (result.comments || []).find((item) => item.comment_id === comment.comment_id);
      if (found?.replies?.length) {
        setData((current) => {
          if (!current?.comments) return current;
          return {
            ...current,
            comments: current.comments.map((item) => item.comment_id === comment.comment_id ? { ...item, replies: found.replies } : item),
          };
        });
      }
      setExpanded((current) => ({ ...current, [key]: true }));
    } catch {
      /* keep silent */
    } finally {
      setRepliesLoading((current) => ({ ...current, [key]: false }));
    }
  };

  const comments = useMemo(() => data?.comments || [], [data]);
  const stickerList = stickers?.stickers || [];

  return (
    <Sheet open={open} onClose={onClose} title={<span>{t('comments.title')}{comments.length ? ` · ${comments.length}` : ''}</span>}>
      <div className="sheet-tabs">
        <button className={`tab ${tab === 'comments' ? 'on' : ''}`} onClick={() => setTab('comments')}>{t('comments.title')}</button>
        <button className={`tab ${tab === 'stickers' ? 'on' : ''}`} onClick={() => setTab('stickers')}>{t('comments.stickers')}</button>
      </div>
      <div className="sheet-body">
        {tab === 'comments' ? (
          loading ? (
            <State icon="comment" title={t('comments.loading')}><Spinner /></State>
          ) : error ? (
            <State icon="comment" title={error} />
          ) : !comments.length ? (
            <State icon="comment" title={t('comments.empty')} />
          ) : (
            comments.map((comment, index) => {
              const key = comment.comment_id || `c-${index}`;
              const isOpen = expanded[key];
              const replies = comment.replies || [];
              return (
                <div className="comment" key={key}>
                  <Avatar src={null} name={comment.user} size={32} />
                  <div className="main">
                    <div className="user">{comment.user}</div>
                    <div className="text">{comment.text}</div>
                    <div className="meta">
                      {comment.created_at ? <span>{comment.created_at}</span> : null}
                      <span>{comment.likes} {t('comments.likes')}</span>
                      {comment.reply_count > 0 ? (
                        <button
                          className="reply-toggle"
                          onClick={() => {
                            if (isOpen) setExpanded((current) => ({ ...current, [key]: false }));
                            else if (replies.length) setExpanded((current) => ({ ...current, [key]: true }));
                            else loadReplies(comment);
                          }}
                        >
                          {repliesLoading[key] ? <Spinner size={13} /> : <Icon name="chevron" />}
                          {isOpen ? t('comments.hideReplies') : `${t('comments.replies')} (${comment.reply_count})`}
                        </button>
                      ) : null}
                    </div>
                    {isOpen && replies.length ? (
                      <div className="replies">
                        {replies.map((reply, replyIndex) => (
                          <div className="reply" key={reply.reply_id || `${key}-${replyIndex}`}>
                            <Avatar src={null} name={reply.user} size={26} />
                            <div className="main">
                              <div className="user">{reply.user}</div>
                              <div className="text">{reply.text}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })
          )
        ) : stickersLoading ? (
          <State icon="sticker" title={t('comments.stickersLoading')}><Spinner /></State>
        ) : stickersError ? (
          <State icon="sticker" title={stickersError} />
        ) : !stickerList.length ? (
          <State icon="sticker" title={t('comments.stickersEmpty')} />
        ) : (
          <>
            {stickers?.statistics ? (
              <div className="sticker-stats">
                {stickers.statistics.total_stickers_found || 0} {t('comments.stickersFound')}
                {' · '}
                {stickers.statistics.total_stickers_downloaded || 0} {t('comments.stickersDownloaded')}
              </div>
            ) : null}
            <div className="sticker-grid">
              {stickerList.map((sticker, index) => {
                const filePath = sticker.download?.file_path;
                const src = sticker.sticker?.sticker_url || (filePath ? `/output/${filePath}` : '');
                if (!src) return null;
                return (
                  <div className="sticker-cell" key={sticker.comment_id || index}>
                    <img src={src} alt="" loading="lazy" />
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}
