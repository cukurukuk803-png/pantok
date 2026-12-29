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
  type?: 'tiktok';
}

export interface DramaCard {
  type: 'drama';
  drama_id: string;
  title: string;
  cover_url: string;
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

export interface FypResponse {
  page: number;
  limit: number;
  total: number;
  pool_size: number;
  has_more: boolean;
  items: FeedItem[];
  cache_warming: boolean;
}

export interface HandshakeResponse {
  token: string;
  issued_at: number;
  expires_at: number;
}

export interface SearchUser {
  profile?: string | null;
  name?: string | null;
  username?: string | null;
  verified?: string | null;
  followers?: number | null;
  following?: number | null;
  likes?: number | null;
  videos?: number | null;
  bio?: string | null;
  profile_url?: string | null;
}

export interface SearchResponse {
  query: string;
  type: string;
  videos: VideoItem[] | null;
  users: SearchUser[] | null;
  total: number;
}

export interface ProfileResponse {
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
  analytics: {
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

export interface CommentsResponse {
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
  comments?: CommentItem[];
  message?: string;
}

export interface StickerItem {
  comment_id?: string | null;
  user?: { username?: string | null; nickname?: string | null };
  sticker?: { sticker_url?: string | null; is_animated?: boolean; sticker_format?: string | null };
  download?: { file_path?: string | null; status?: string | null };
}

export interface StickersResponse {
  video?: unknown;
  statistics?: {
    total_comments_scanned?: number;
    total_stickers_found?: number;
    total_stickers_downloaded?: number;
    total_download_failed?: number;
  };
  stickers?: StickerItem[];
}

export interface MediaItem {
  label: string;
  quality: string | null;
  format: string;
  content_type: string;
  file_size_bytes: number | null;
  file_size_human: string | null;
  url: string;
}

export interface DownloadResponse {
  platform: string | null;
  type: string | null;
  title: string | null;
  creator: { name: string; username: string | null; avatar: string | null } | null;
  thumbnail: string | null;
  media_count: number;
  media: MediaItem[];
}

export interface DramaListItem {
  drama_id: string;
  title: string;
  cover_url?: string | null;
  description?: string | null;
  genre?: string | null;
  tags?: string[];
  total_episodes?: number | null;
  rating?: number | string | null;
  drama_status?: string | null;
  category_name?: string | null;
}

export interface Episode {
  episode_id?: string | number;
  episode_number?: number | string;
  episode_title?: string | null;
  episode_access?: string;
  stream_url_hls?: string | null;
  stream_url_mp4?: string | null;
  thumbnail_url?: string | null;
}
