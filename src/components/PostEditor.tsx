import { useState } from 'react';
import api from '../api';
import PostScreen from './PostScreen';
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
  const first = { category: post?.category_cd ?? ('free' as PostCategory), title: post?.title ?? '', content: post?.content ?? '' };
  const [category, setCategory] = useState<PostCategory>(first.category);
  const [title, setTitle] = useState(first.title);
  const [content, setContent] = useState(first.content);
  const [saving, setSaving] = useState(false);
  const changed = category !== first.category || title !== first.title || content !== first.content;
  const ready = !!title.trim() && !!content.trim();

  const close = async () => {
    if (changed && !(await showConfirm('작성 중인 내용이 사라집니다. 나갈까요?', { tone: 'danger', confirmText: '나가기' }))) return;
    onClose();
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await api.post('/team_post/save', { team_uid: teamUid, post_seq: post?.post_seq, category_cd: category, title, content });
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
        <textarea className="ui-input post-editor-text" aria-label="본문" placeholder="내용을 입력해주세요." maxLength={CONTENT_MAX} value={content} onChange={e => setContent(e.target.value)} />
        <p className="post-count">{content.length.toLocaleString()} / {CONTENT_MAX.toLocaleString()}자</p>
      </div>
    </PostScreen>
  );
}
