import { useEffect, useState } from 'react';
import api from '../api';
import PostScreen from './PostScreen';
import SoccerBallLoader from './SoccerBallLoader';
import { RichContent } from './richText';
import { CATEGORY_LABEL, errorText, fullDate, type PostLog } from './postTypes';

const ACTION: Record<PostLog['action_cd'], { name: string; label: string }> = {
  create: { name: '등록', label: 'ui-label is-active' },
  update: { name: '수정', label: 'ui-label is-parent' },
  delete: { name: '삭제', label: 'ui-label is-injury' },
  pin: { name: '고정', label: 'ui-label' },
  unpin: { name: '고정 해제', label: 'ui-label' },
};

// [관리자] 게시글 로그: 누가 언제 무엇을 했는지. 수정·삭제는 바뀌기 전 내용
export default function PostLogScreen({ teamUid, onClose }: { teamUid: string; onClose: () => void }) {
  const [logs, setLogs] = useState<PostLog[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/team_post/log', { params: { team_uid: teamUid } })
      .then(res => setLogs(res.data))
      .catch(err => setError(errorText(err, '로그를 불러오지 못했습니다.')));
  }, [teamUid]);

  return (
    <PostScreen title="게시글 로그" onClose={onClose}>
      <p className="card-desc">최근 100건입니다. 누르면 내용을 볼 수 있고, 수정·삭제는 바뀌기 전 내용이 보입니다.</p>
      {error ? <p className="post-empty">{error}</p>
        : !logs ? <SoccerBallLoader inline message="로그를 불러오는 중..." />
        : logs.length === 0 ? <p className="post-empty">아직 로그가 없습니다.</p>
        : logs.map(l => (
          <details key={l.log_seq} className="post-log">
            <summary>
              <span className={ACTION[l.action_cd].label}>{ACTION[l.action_cd].name}</span>
              <span className="post-log-title">{l.title}</span>
              <span className="post-log-meta">{l.worker_name} · {fullDate(l.create_dt)} · {l.category_cd ? CATEGORY_LABEL[l.category_cd] : ''} {l.post_seq}번 글</span>
            </summary>
            <RichContent content={l.content ?? ''} html={l.html} />
          </details>
        ))}
    </PostScreen>
  );
}
