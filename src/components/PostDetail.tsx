import { useEffect, useState } from 'react';
import api from '../api';
import Icon from './Icon';
import PostPoll from './PostPoll';
import PostScreen from './PostScreen';
import PostShareButton from './PostShareButton';
import SoccerBallLoader from './SoccerBallLoader';
import { RichContent, linkify } from './richText';
import { showAlert, showConfirm } from './Dialog';
import { CATEGORY_LABEL, COMMENT_MAX, errorText, fullDate, type PostComment, type PostDetailData } from './postTypes';

function LikeButton({ liked, count, onClick, label }: { liked: boolean; count: number; onClick: () => void; label: string }) {
  return (
    <button type="button" className={`post-like${liked ? ' on' : ''}`} aria-pressed={liked} aria-label={`${label} 좋아요 ${count}개`} onClick={onClick}>
      <Icon name="heart" weight={liked ? 'fill' : 'regular'} size={18} />{count}
    </button>
  );
}

// 글 보기: 본문 · 투표 · 좋아요 · 덧글
export default function PostDetail({ postSeq, onClose, onEdit }: {
  postSeq: number;
  onClose: () => void;
  onEdit: (post: PostDetailData) => void;
}) {
  const [post, setPost] = useState<PostDetailData | null>(null);
  const [viewCount, setViewCount] = useState(0); // 내 조회까지 포함한 수 (읽음 기록의 응답)
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [comment, setComment] = useState('');
  const [editing, setEditing] = useState<{ seq: number; text: string } | null>(null);

  // 본문과 읽음 기록을 동시에 보내 기다리는 시간을 줄임. 읽음은 1인 1회만 서버에 기록됨
  useEffect(() => {
    let alive = true;
    api.get('/team_post/detail', { params: { post_seq: postSeq } })
      .then(res => { if (alive) setPost(res.data); })
      .catch(err => { if (alive) setError(errorText(err, '글을 불러오지 못했습니다.')); });
    api.post('/team_post/view', { post_seq: postSeq })
      .then(res => { if (alive) setViewCount(res.data.view_count); })
      .catch(() => {});
    return () => { alive = false; };
  }, [postSeq]);

  const setComments = (change: (list: PostComment[]) => PostComment[]) => setPost(prev => prev && { ...prev, comments: change(prev.comments) });

  // 서버 작업 한 건: 실패하면 이유를 알리고 false
  const run = async (work: () => Promise<unknown>, failText: string) => {
    if (busy) return false;
    setBusy(true);
    try {
      await work();
      return true;
    } catch (err) {
      showAlert(errorText(err, failText));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const toggleLike = (target: 'post' | 'comment', seq: number, like: boolean) => run(async () => {
    const { data } = await api.post('/team_post/like', { target_cd: target, target_seq: seq, like });
    const state = { liked: data.liked as boolean, like_count: data.like_count as number };
    setPost(prev => prev && (target === 'post'
      ? { ...prev, ...state }
      : { ...prev, comments: prev.comments.map(c => (c.comment_seq === seq ? { ...c, ...state } : c)) }));
  }, '좋아요를 반영하지 못했습니다.');

  const vote = (optionSeqs: number[]) => run(async () => {
    const { data } = await api.post('/team_post/poll/vote', { post_seq: postSeq, option_seqs: optionSeqs });
    setPost(prev => prev && { ...prev, poll: data });
  }, '투표하지 못했습니다.');

  const togglePin = (pin: boolean) => run(async () => {
    await api.post('/team_post/pin', { post_seq: postSeq, pin });
    setPost(prev => prev && { ...prev, pinned: pin });
  }, '상단 고정을 바꾸지 못했습니다.');

  const removePost = async () => {
    if (!(await showConfirm('이 글을 삭제할까요?', { tone: 'danger', confirmText: '삭제' }))) return;
    if (await run(() => api.post('/team_post/delete', { post_seq: postSeq }), '글을 삭제하지 못했습니다.')) onClose();
  };

  // 덧글은 글 전체를 다시 불러오지 않고 바뀐 것만 화면에 반영
  const saveComment = async (text: string, commentSeq?: number) => {
    const ok = await run(async () => {
      const { data } = await api.post('/team_post/comment/save', { post_seq: postSeq, comment_seq: commentSeq, content: text });
      setComments(list => (commentSeq ? list.map(c => (c.comment_seq === commentSeq ? data : c)) : [...list, data]));
    }, '덧글을 저장하지 못했습니다.');
    if (ok && commentSeq) setEditing(null);
    else if (ok) setComment('');
  };

  const removeComment = async (c: PostComment) => {
    if (!(await showConfirm('이 덧글을 삭제할까요?', { tone: 'danger', confirmText: '삭제' }))) return;
    run(async () => {
      await api.post('/team_post/comment/delete', { comment_seq: c.comment_seq });
      setComments(list => list.filter(x => x.comment_seq !== c.comment_seq));
    }, '덧글을 삭제하지 못했습니다.');
  };

  // 쓰던 덧글이 있으면 나가기 전에 확인
  const close = async () => {
    if ((comment.trim() || editing) && !(await showConfirm('쓰던 덧글이 사라집니다. 나갈까요?', { tone: 'danger', confirmText: '나가기' }))) return;
    onClose();
  };

  return (
    <PostScreen
      title="게시글"
      onClose={close}
      actions={post && (
        <>
          {post.can_edit && <button type="button" className="ui-btn ui-btn-sm ui-btn-neutral" onClick={() => onEdit(post)}>수정</button>}
          {post.can_delete && <button type="button" className="ui-btn ui-btn-sm ui-btn-danger-soft" onClick={removePost} disabled={busy}>삭제</button>}
        </>
      )}
    >
      {error && !post ? (
        <p className="post-empty">{error}</p>
      ) : !post ? (
        <SoccerBallLoader inline message="글을 불러오는 중..." />
      ) : (
        <>
          <div className="post-labels">
            <span className={`ui-label${post.category_cd === 'notice' ? ' is-info' : ''}`}>{CATEGORY_LABEL[post.category_cd]}</span>
            {post.pinned && <span className="ui-label"><Icon name="push-pin" weight="fill" size={16} />고정</span>}
          </div>
          <h3 className="post-title">{post.title}</h3>
          <div className="post-meta">
            <b>{post.writer_name}</b>
            <span>{fullDate(post.create_dt)}</span>
            <span>조회 {Math.max(post.view_count, viewCount)}명</span>
          </div>
          {post.update_dt && <p className="post-edited">{fullDate(post.update_dt)} 수정됨</p>}
          <RichContent content={post.content} html={post.html} />
          {post.poll && <PostPoll poll={post.poll} busy={busy} onVote={vote} />}

          <div className="post-actions">
            <LikeButton liked={post.liked} count={post.like_count} label="게시글" onClick={() => toggleLike('post', post.post_seq, !post.liked)} />
            <span className="ui-btn-group">
              {post.can_pin && (
                <button type="button" className="ui-btn ui-btn-text" onClick={() => togglePin(!post.pinned)} disabled={busy}>
                  <Icon name="push-pin" size={16} />{post.pinned ? '고정 해제' : '상단 고정'}
                </button>
              )}
              <PostShareButton post={post} />
            </span>
          </div>

          <h4 className="post-comment-title">덧글 {post.comments.length}</h4>
          {post.comments.length === 0 && <p className="post-empty">첫 덧글을 남겨보세요.</p>}
          <ul className="post-comments">
            {post.comments.map(c => (
              <li key={c.comment_seq}>
                <div className="post-meta">
                  <b>{c.writer_name}</b>
                  <span>{fullDate(c.create_dt)}</span>
                  {c.update_dt && <span>수정됨</span>}
                </div>
                {editing?.seq === c.comment_seq ? (
                  <>
                    <textarea className="ui-input" aria-label="덧글 수정" maxLength={COMMENT_MAX} autoFocus value={editing.text} onChange={e => setEditing({ seq: c.comment_seq, text: e.target.value })} />
                    <div className="ui-btn-group post-comment-tools">
                      <button type="button" className="ui-btn ui-btn-sm ui-btn-neutral" onClick={() => setEditing(null)}>취소</button>
                      <button type="button" className="ui-btn ui-btn-sm ui-btn-primary" onClick={() => saveComment(editing.text, c.comment_seq)} disabled={busy || !editing.text.trim()}>저장</button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="post-comment-text">{linkify(c.content)}</p>
                    <div className="post-comment-tools">
                      <LikeButton liked={c.liked} count={c.like_count} label={`${c.writer_name} 덧글`} onClick={() => toggleLike('comment', c.comment_seq, !c.liked)} />
                      {c.can_edit && <button type="button" className="ui-btn ui-btn-text is-muted" onClick={() => setEditing({ seq: c.comment_seq, text: c.content })}>수정</button>}
                      {c.can_delete && <button type="button" className="ui-btn ui-btn-text is-muted" onClick={() => removeComment(c)}>삭제</button>}
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>

          <div className="post-comment-form">
            <textarea className="ui-input" aria-label="덧글" placeholder="덧글을 입력해주세요." maxLength={COMMENT_MAX} value={comment} onChange={e => setComment(e.target.value)} />
            <button type="button" className="ui-btn ui-btn-md ui-btn-primary ui-btn-block" onClick={() => saveComment(comment)} disabled={busy || !comment.trim()}>덧글 등록</button>
          </div>
        </>
      )}
    </PostScreen>
  );
}
