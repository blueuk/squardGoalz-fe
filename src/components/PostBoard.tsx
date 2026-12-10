import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import api from '../api';
import Icon from './Icon';
import PostDetail from './PostDetail';
import PostLogScreen from './PostLogScreen';
import PostScreen from './PostScreen';
import { showAlert } from './Dialog';
import { usePermission } from '../permissions';
import { CATEGORY_LABEL, shortDate, type PostCategory, type PostDetailData, type PostSummary } from './postTypes';
import './PostBoard.css';

// 에디터는 글을 쓸 때만 내려받음. 앱을 열어 둔 사이 새 버전이 배포되면 옛 파일이 없어져 실패하므로 새로고침으로 최신 버전을 받게 함
const PostEditor = lazy(() => import('./PostEditor').catch(async () => {
  await showAlert('글쓰기 화면을 불러오지 못했습니다. 앱을 새로고침합니다.');
  window.location.reload();
  return new Promise<never>(() => {});
}));

type Filter = PostCategory | 'all';
type Screen = { type: 'detail'; seq: number } | { type: 'edit'; post?: PostDetailData } | { type: 'log' };

const PAGE_SIZE = 10;
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'notice', label: CATEGORY_LABEL.notice },
  { key: 'free', label: CATEGORY_LABEL.free },
];

// 소식 탭 게시판: 목록 카드 + 글 보기 · 글쓰기 · 로그(관리자) 전체 화면
export default function PostBoard({ teamUid, openPostSeq, onOpened }: {
  teamUid: string;
  openPostSeq?: number | null; // 공유 링크로 들어오면 바로 열 글
  onOpened?: () => void;
}) {
  const { can } = usePermission();
  const [filter, setFilter] = useState<Filter>('all');
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [screen, setScreen] = useState<Screen | null>(() => (openPostSeq ? { type: 'detail', seq: openPostSeq } : null));
  const requestId = useRef(0); // 늦게 온 이전 응답은 버림

  // 이미 보이는 글(shown) 뒤로 이어 붙임. shown 이 비어 있으면 처음부터
  const load = useCallback(async (category: Filter, shown: PostSummary[], limit: number) => {
    const id = ++requestId.current;
    try {
      const res = await api.get('/team_post/list', {
        params: { team_uid: teamUid, category_cd: category === 'all' ? undefined : category, offset: shown.length, limit: Math.min(limit, 50) },
      });
      if (id !== requestId.current) return;
      // 보는 사이 새 글이 올라와 순서가 밀리면 같은 글이 또 올 수 있어 걸러냄
      const seen = new Set(shown.map(p => p.post_seq));
      setPosts([...shown, ...(res.data.items as PostSummary[]).filter(p => !seen.has(p.post_seq))]);
      setTotal(res.data.total);
      setState('ready');
    } catch {
      if (id === requestId.current) setState('error');
    }
  }, [teamUid]);

  // 한 번 열었으면 링크를 비워, 다른 탭에 다녀와도 다시 열리지 않게 함
  useEffect(() => { if (openPostSeq) onOpened?.(); }, [openPostSeq, onOpened]);

  useEffect(() => { load('all', [], PAGE_SIZE); }, [load]);

  const changeFilter = (next: Filter) => {
    setFilter(next);
    setState('loading');
    load(next, [], PAGE_SIZE);
  };

  // 글을 보고 나오면 조회·좋아요·덧글 수가 바뀌었을 수 있어 보던 만큼 다시 불러옴
  const backToList = () => {
    setScreen(null);
    load(filter, [], Math.max(posts.length, PAGE_SIZE));
  };

  return (
    <div className="card post-board">
      <div className="card-title">
        <span>게시판</span>
        <span className="ui-btn-group">
          {can('post.manage') && (
            <button type="button" className="ui-btn ui-btn-sm ui-btn-neutral" onClick={() => setScreen({ type: 'log' })}>로그</button>
          )}
          <button type="button" className="ui-btn ui-btn-sm ui-btn-primary" onClick={() => setScreen({ type: 'edit' })}>
            <Icon name="pencil-simple" size={16} />글쓰기
          </button>
        </span>
      </div>

      <div className="post-chips" role="group" aria-label="카테고리">
        {FILTERS.map(f => (
          <button key={f.key} type="button" className="ui-chip" aria-pressed={filter === f.key} onClick={() => changeFilter(f.key)}>{f.label}</button>
        ))}
      </div>

      {state === 'loading' ? (
        <p className="post-empty">글을 불러오는 중...</p>
      ) : state === 'error' ? (
        <div className="post-empty">
          글을 불러오지 못했습니다.
          <button type="button" className="ui-btn ui-btn-text" onClick={() => changeFilter(filter)}>다시 시도</button>
        </div>
      ) : posts.length === 0 ? (
        <p className="post-empty">아직 올라온 글이 없습니다.</p>
      ) : (
        <ul className="post-list">
          {posts.map(p => (
            <li key={p.post_seq}>
              <button type="button" onClick={() => setScreen({ type: 'detail', seq: p.post_seq })}>
                <span className="post-row-title">
                  {p.pinned && <Icon name="push-pin" weight="fill" size={16} title="상단 고정" />}
                  {p.category_cd === 'notice' && <span className="ui-label is-info">공지</span>}
                  {p.has_poll && <span className="ui-label">투표</span>}
                  <span className="post-row-text">{p.title}</span>
                </span>
                <span className="post-row-meta">
                  <span>{p.writer_name}</span>
                  <span>{shortDate(p.create_dt)}</span>
                  <span>조회 {p.view_count}</span>
                  <span>좋아요 {p.like_count}</span>
                  <span>덧글 {p.comment_count}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {state === 'ready' && posts.length < total && (
        <button type="button" className="ui-btn ui-btn-md ui-btn-neutral ui-btn-block" onClick={() => load(filter, posts, PAGE_SIZE)}>
          더 보기 ({posts.length} / {total})
        </button>
      )}

      {screen?.type === 'detail' && (
        <PostDetail postSeq={screen.seq} onClose={backToList} onEdit={post => setScreen({ type: 'edit', post })} />
      )}
      {screen?.type === 'edit' && (
        <Suspense fallback={<PostScreen title="글쓰기" onClose={() => setScreen(null)}><p className="post-empty">에디터를 불러오는 중...</p></PostScreen>}>
          <PostEditor
            teamUid={teamUid}
            post={screen.post}
            onClose={() => setScreen(screen.post ? { type: 'detail', seq: screen.post.post_seq } : null)}
            onSaved={seq => setScreen({ type: 'detail', seq })}
          />
        </Suspense>
      )}
      {screen?.type === 'log' && <PostLogScreen teamUid={teamUid} onClose={() => setScreen(null)} />}
    </div>
  );
}
