import Icon from './Icon';

const WINDOW = 5; // 한 번에 보여줄 페이지 번호 수

// 페이지 번호: ‹ 1 2 3 4 5 ›  (한 페이지뿐이면 표시하지 않음)
export default function Pagination({ page, pageCount, onChange, label }: {
  page: number; // 1부터
  pageCount: number;
  onChange: (page: number) => void;
  label: string;
}) {
  if (pageCount <= 1) return null;
  const first = Math.max(1, Math.min(page - Math.floor(WINDOW / 2), pageCount - WINDOW + 1));
  const pages = Array.from({ length: Math.min(WINDOW, pageCount) }, (_, i) => first + i);
  return (
    <nav className="ui-pages" aria-label={label}>
      <button type="button" onClick={() => onChange(page - 1)} disabled={page === 1} aria-label="이전 페이지"><Icon name="caret-left" size={16} /></button>
      {pages.map(p => (
        <button key={p} type="button" onClick={() => onChange(p)} aria-current={p === page ? 'page' : undefined} aria-label={`${p}페이지`}>{p}</button>
      ))}
      <button type="button" onClick={() => onChange(page + 1)} disabled={page === pageCount} aria-label="다음 페이지"><Icon name="caret-right" size={16} /></button>
    </nav>
  );
}
