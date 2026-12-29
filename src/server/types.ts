export interface Category {
  id: string;
  label: string;
  icon: string;
  query: string;
}

export interface VideoItem {
  video_id: string;
  title?: string | null;
  video_url?: string | null;
  author?: string | null;
  author_url?: string | null;
  cover?: string | null;
  play_url?: string | null;
  play_count?: number | null;
  like_count?: number | null;
  comment_count?: number | null;
  share_count?: number | null;
  creator_time?: string | null;
  duration?: number | null;
  music?: { title: string; author: string; url?: string | null } | null;
  hashtags?: string[];
  category?: string;
  source?: string;
  enriched?: boolean;
  first_seen_at?: number;
  last_seen_at?: number;
  type?: 'tiktok';
}

export interface DramaCard {
  type: 'drama';
  drama_id: string;
  title: string;
  cover_url: string;
  thumbnail_url?: string | null;
  description?: string | null;
  genre?: string | null;
  category_name?: string | null;
  tags?: string[];
  total_episodes?: number | null;
  rating?: number | string | null;
  drama_status?: string | null;
  web_url?: string | null;
  view_count?: number | null;
  source?: string;
  source_label?: string;
  external?: boolean;
}

export type FeedItem = VideoItem | DramaCard;

export interface SessionEvent {
  video_id: string;
  category?: string | null;
  tags: string[];
  dwell_ms: number;
  replays: number;
  liked: boolean;
  skipped: boolean;
  at: number;
}

export interface Session {
  session_id: string;
  categories: string[];
  created_at: string;
  events?: SessionEvent[];
  seen_ids?: string[];
  saved_ids?: string[];
  saved_items?: VideoItem[];
}

export interface CacheEntry<T = unknown> {
  cached_at: number;
  ttl_minutes: number;
  data: T;
}

export interface VideoMeta {
  title: string | null;
  author: string | null;
  cover: string | null;
  play_url: string | null;
  duration: number | null;
  play_count: number | null;
  like_count: number | null;
  comment_count: number | null;
  share_count: number | null;
  creator_time: string | null;
  music: { title: string; author: string; url?: string | null } | null;
  hashtags: string[];
}

export interface PoolState {
  updated_at: number;
  videos: Record<string, VideoItem>;
}

export interface CrawlState {
  tags: string[];
  authors: string[];
  tag_cursor: number;
  author_cursor: number;
  updated_at: number;
}

export interface ProfileResult {
  username: string;
  nickname: string | null;
  avatar: string | null;
  verified: boolean;
  private: boolean;
  bio: string | null;
  followers: number | null;
  following: number | null;
  likes: number | null;
  videos: number | null;
  profile_url: string | null;
  analytics?: {
    engagementRate: string | null;
    avgLikesPerVideo: number | null;
    region: string | null;
    createdAt: string | null;
  } | null;
  warning?: string;
}

export interface CommentItem {
  comment_id: string | null;
  user: string;
  text: string;
  likes: number;
  reply_count: number;
  created_at: string | null;
  replies?: Array<{
    reply_id: string | null;
    user: string;
    text: string;
    likes: number;
    created_at: string | null;
  }>;
}

export interface CommentsResult {
  status: string;
  source?: string;
  post?: {
    video_id: string | null;
    author: string | null;
    caption: string | null;
    play_count: number | null;
    like_count: number | null;
    comment_count: number | null;
    share_count: number | null;
    created_at: string | null;
  };
  total_fetched?: number;
  with_replies?: boolean;
  comments?: CommentItem[];
  message?: string;
}
