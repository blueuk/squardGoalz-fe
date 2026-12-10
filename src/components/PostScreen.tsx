import { useEffect, type ReactNode } from 'react';
import Icon from './Icon';

// 게시판 전체 화면 틀: 위에 뒤로 + 제목 + 오른쪽 버튼, 아래는 스크롤되는 본문
export default function PostScreen({ title, onClose, actions, children }: {
  title: string;
  onClose: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    document.body.classList.add('scroll-lock');
    return () => document.body.classList.remove('scroll-lock');
  }, []);

  return (
    <div className="post-screen" role="dialog" aria-modal="true" aria-label={title}>
      <div className="post-screen-top">
        <button type="button" className="post-screen-back" onClick={onClose} aria-label="뒤로"><Icon name="caret-left" size={24} /></button>
        <h2>{title}</h2>
        <div className="ui-btn-group">{actions}</div>
      </div>
      <div className="post-screen-body">{children}</div>
    </div>
  );
}
