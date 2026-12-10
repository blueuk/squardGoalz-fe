// 소식 탭 게시판 (백엔드 teamPost/teamPostResponse.py 와 같은 모양)
export type PostCategory = 'notice' | 'free';

export const CATEGORY_LABEL: Record<PostCategory, string> = { notice: '공지', free: '자유' };
export const TITLE_MAX = 100;
export const CONTENT_MAX = 5000;
export const COMMENT_MAX = 500;

export interface PostSummary {
  post_seq: number;
  category_cd: PostCategory;
  title: string;
  pinned: boolean;
  writer_name: string;
  create_dt: string; // 한국시간, 시간대 표시 없음 (2026-12-10T21:03:15)
  update_dt: string | null;
  view_count: number;
  like_count: number;
  comment_count: number;
}

export interface PostComment {
  comment_seq: number;
  content: string;
  writer_name: string;
  create_dt: string;
  update_dt: string | null;
  like_count: number;
  liked: boolean;
  can_edit: boolean;
  can_delete: boolean;
}

export interface PostDetailData extends PostSummary {
  content: string;
  liked: boolean;
  can_edit: boolean;
  can_delete: boolean;
  can_pin: boolean;
  comments: PostComment[];
}

export interface PostLog {
  log_seq: number;
  post_seq: number;
  action_cd: 'create' | 'update' | 'delete' | 'pin' | 'unpin';
  category_cd: PostCategory | null;
  title: string | null;
  content: string | null;
  worker_name: string;
  create_dt: string;
}

// 서버가 한국시간으로 주므로 기기 시간대로 바꾸지 않고 글자 그대로 자름
export const fullDate = (dt: string) => `${dt.slice(0, 10).replace(/-/g, '.')} ${dt.slice(11, 19)}`;
export const shortDate = (dt: string) => dt.slice(0, 10).replace(/-/g, '.');

// 서버가 알려준 이유가 있으면 그대로 보여줌
export const errorText = (err: unknown, fallback: string) => {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return typeof detail === 'string' ? detail : fallback;
};
