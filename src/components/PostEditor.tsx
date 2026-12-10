import { useState } from 'react';
import api from '../api';
import Icon from './Icon';
import PostScreen from './PostScreen';
import PostPollForm, { newPoll, pollReady, toDraft, toPayload, type PollDraft } from './PostPollForm';
import RichEditor, { type RichValue } from './RichEditor';
import { textToHtml } from './richText';
import { showAlert, showConfirm } from './Dialog';
import { usePermission } from '../permissions';
import { CATEGORY_LABEL, CONTENT_MAX, TITLE_MAX, errorText, type PostCategory, type PostDetailData } from './postTypes';

// 글쓰기 · 글 수정. 공지 카테고리는 관리자에게만 보임 (서버에서도 다시 확인)
export default function PostEditor({ teamUid, post, onClose, onSaved }: {
  teamUid: string;
  post?: PostDetailData; // 없으면 새 글
  onClose: () => void;
  onSaved: (postSeq: number) => void;
}) {
  const { can } = usePermission();
  const [first] = useState(() => ({
    category: post?.category_cd ?? ('free' as PostCategory),
    title: post?.title ?? '',
    html: post ? (post.html ? post.content : textToHtml(post.content)) : '',
    poll: post?.poll ? toDraft(post.poll) : null,
  }));
  const [category, setCategory] = useState<PostCategory>(first.category);
  const [title, setTitle] = useState(first.title);
  const [body, setBody] = useState<RichValue>({ html: first.html, text: '', media: false });
  const [bodyChanged, setBodyChanged] = useState(false);
  const [uploading, setUploading] = useState(false); // 사진을 올리는 중에는 저장하지 않음
  const [poll, setPoll] = useState<PollDraft | null>(first.poll);
  const [saving, setSaving] = useState(false);
  const changed = category !== first.category || title !== first.title || bodyChanged || JSON.stringify(poll) !== JSON.stringify(first.poll);
  const tooLong = body.text.length > CONTENT_MAX;
  const ready = !!title.trim() && (!!body.text.trim() || body.media) && !tooLong && !uploading && (!poll || pollReady(poll));

  const close = async () => {
    if (changed && !(await showConfirm('작성 중인 내용이 사라집니다. 나갈까요?', { tone: 'danger', confirmText: '나가기' }))) return;
    onClose();
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await api.post('/team_post/save', {
        team_uid: teamUid, post_seq: post?.post_seq, category_cd: category, title, content: body.html, html: true, poll: poll && toPayload(poll),
      });
      onSaved(res.data.post_seq);
    } catch (err) {
      showAlert(errorText(err, '글을 저장하지 못했습니다. 잠시 후 다시 시도해주세요.'));
      setSaving(false);
    }
  };

  return (
    <PostScreen
      title={post ? '글 수정' : '글쓰기'}
      onClose={close}
      actions={<button type="button" className="ui-btn ui-btn-sm ui-btn-primary" onClick={save} disabled={saving || !ready}>{saving ? '저장 중...' : '저장'}</button>}
    >
      <div className="ui-field-stack">
        {can('post.manage') && (
          <div className="post-chips" role="radiogroup" aria-label="카테고리">
            {(['free', 'notice'] as const).map(c => (
              <button key={c} type="button" role="radio" aria-checked={category === c} className="ui-chip" onClick={() => setCategory(c)}>
                {CATEGORY_LABEL[c]}
              </button>
            ))}
          </div>
        )}
        <input className="ui-input" aria-label="제목" placeholder="제목" maxLength={TITLE_MAX} value={title} onChange={e => setTitle(e.target.value)} />
        <RichEditor teamUid={teamUid} initialHtml={first.html} onUploading={setUploading} onChange={(value, changed) => { setBody(value); if (changed) setBodyChanged(true); }} />
        <p className={`post-count${tooLong ? ' is-over' : ''}`}>{body.text.length.toLocaleString()} / {CONTENT_MAX.toLocaleString()}자</p>

        {poll ? (
          <PostPollForm poll={poll} locked={(post?.poll?.voter_count ?? 0) > 0} onChange={setPoll} onRemove={() => setPoll(null)} />
        ) : (
          <button type="button" className="ui-btn ui-btn-md ui-btn-neutral ui-btn-block" onClick={() => setPoll(newPoll())}><Icon name="plus" size={16} />투표 추가</button>
        )}
      </div>
    </PostScreen>
  );
}
