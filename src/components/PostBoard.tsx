import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import api from '../api';
import Icon from './Icon';
import Pagination from './Pagination';
import PostDetail from './PostDetail';
import PostLogScreen from './PostLogScreen';
import PostScreen from './PostScreen';
import SoccerBallLoader from './SoccerBallLoader';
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

const PAGE_SIZE = 5;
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
  const [page, setPage] = useState(1);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [screen, setScreen] = useState<Screen | null>(() => (openPostSeq ? { type: 'detail', seq: openPostSeq } : null));
  const requestId = useRef(0); // 늦게 온 이전 응답은 버림

  const load = useCallback(async (category: Filter, wanted: number) => {
    const id = ++requestId.current;
    const fetchPage = (p: number) => api.get('/team_post/list', {
      params: { team_uid: teamUid, category_cd: category === 'all' ? undefined : category, offset: (p - 1) * PAGE_SIZE, limit: PAGE_SIZE },
    });
    try {
      let current = wanted;
      let res = await fetchPage(current);
      // 마지막 페이지의 글이 모두 삭제됐으면 남은 마지막 페이지로
      if (res.data.items.length === 0 && res.data.total > 0) {
        current = Math.ceil(res.data.total / PAGE_SIZE);
        res = await fetchPage(current);
      }
      if (id !== requestId.current) return;
      setPosts(res.data.items);
      setTotal(res.data.total);
      setPage(current);
      setState('ready');
    } catch {
      if (id === requestId.current) setState('error');
    }
  }, [teamUid]);

  // 한 번 열었으면 링크를 비워, 다른 탭에 다녀와도 다시 열리지 않게 함
  useEffect(() => { if (openPostSeq) onOpened?.(); }, [openPostSeq, onOpened]);

  useEffect(() => { load('all', 1); }, [load]);

  const show = (nextFilter: Filter, nextPage: number) => {
    setFilter(nextFilter);
    setPage(nextPage);
    setState('loading');
    load(nextFilter, nextPage);
  };

  // 글을 보고 나오면 조회·좋아요·덧글 수가 바뀌었을 수 있어 보던 페이지를 다시 불러옴 (기존 목록을 보여주며 조용히)
  const backToList = () => {
    setScreen(null);
    load(filter, page);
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
          <button key={f.key} type="button" className="ui-chip" aria-pressed={filter === f.key} onClick={() => show(f.key, 1)}>{f.label}</button>
        ))}
      </div>

      {state === 'loading' ? (
        <SoccerBallLoader inline message="글을 불러오는 중..." />
      ) : state === 'error' ? (
        <div className="post-empty">
          글을 불러오지 못했습니다.
          <button type="button" className="ui-btn ui-btn-text" onClick={() => show(filter, page)}>다시 시도</button>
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
      {state !== 'error' && <Pagination page={page} pageCount={Math.ceil(total / PAGE_SIZE)} onChange={p => show(filter, p)} label="게시글 페이지" />}

      {screen?.type === 'detail' && (
        <PostDetail postSeq={screen.seq} onClose={backToList} onEdit={post => setScreen({ type: 'edit', post })} />
      )}
      {screen?.type === 'edit' && (
        <Suspense fallback={<PostScreen title="글쓰기" onClose={() => setScreen(null)}><SoccerBallLoader inline message="에디터를 불러오는 중..." /></PostScreen>}>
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
