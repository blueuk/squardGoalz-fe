import type { ReactNode } from 'react';

// 게시글 본문 서식. 값은 백엔드 teamPost/richText.py 와 같아야 함 (서버가 이 값만 남김)
export const TEXT_COLORS = [
  { value: '#6b7684', name: '회색' },
  { value: '#d92d3b', name: '빨강' },
  { value: '#b25e00', name: '주황' },
  { value: '#15904a', name: '초록' },
  { value: '#1b64da', name: '파랑' },
  { value: '#7c3aed', name: '보라' },
];
export const TEXT_SIZES = [
  { value: '13px', name: '작게' },
  { value: null, name: '보통' },
  { value: '20px', name: '크게' },
  { value: '24px', name: '더 크게' },
];

const toHex = (color: string) => {
  const rgb = color.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
  return rgb ? `#${rgb.slice(1).map(n => Number(n).toString(16).padStart(2, '0')).join('')}` : color.toLowerCase();
};

// 허용한 색·크기만 읽음
const readStyle = (el: HTMLElement) => {
  const color = toHex(el.style.color);
  const size = el.style.fontSize;
  return {
    color: TEXT_COLORS.some(c => c.value === color) ? color : undefined,
    size: TEXT_SIZES.some(s => s.value === size) ? size : undefined,
  };
};

// 글 속 인터넷 주소를 누를 수 있는 링크로 (http·https 만)
const URL_RE = /(https?:\/\/[^\s<>"']+)/g;
export const linkify = (text: string): ReactNode => text.split(URL_RE).map((part, i) => (
  i % 2 ? <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part}</a> : part
));

function toNode(node: Node, key: number): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return <span key={key}>{linkify(node.textContent ?? '')}</span>;
  if (!(node instanceof HTMLElement)) return null;
  const children = Array.from(node.childNodes).map(toNode);
  switch (node.tagName) {
    case 'P': return <p key={key}>{children.length ? children : <br />}</p>;
    case 'BR': return <br key={key} />;
    case 'STRONG': return <strong key={key}>{children}</strong>;
    case 'EM': return <em key={key}>{children}</em>;
    case 'U': return <u key={key}>{children}</u>;
    case 'SPAN': {
      const { color, size } = readStyle(node);
      return <span key={key} style={{ color, fontSize: size && `calc(${size} * var(--scale-factor, 1))` }}>{children}</span>;
    }
    default: return null;
  }
}

// 본문 보기. HTML 을 화면에 그대로 넣지 않고 허용한 서식만 React 요소로 다시 만듦
// (DOMParser 문서에서는 스크립트가 실행되지 않음)
export function RichContent({ content, html }: { content: string; html: boolean }) {
  if (!html) return <div className="post-content is-text">{linkify(content)}</div>;
  const doc = new DOMParser().parseFromString(content, 'text/html');
  return <div className="post-content">{Array.from(doc.body.childNodes).map(toNode)}</div>;
}

// 서식 없는 예전 글을 에디터에서 열 때
export const textToHtml = (text: string) => text.split('\n')
  .map(line => `<p>${line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`).join('');

// 다른 곳에서 복사해 붙일 때: 저장되지 않을 색·크기는 붙이는 순간 빼서 보이는 대로 저장되게 함
export const cleanPasted = (html: string) => {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.body.querySelectorAll<HTMLElement>('[style]').forEach(el => {
    const { color, size } = readStyle(el);
    // el.style 로 넣으면 rgb() 로 바뀌어 서식 버튼 표시와 맞지 않으므로 글자 그대로 넣음
    el.setAttribute('style', [color && `color: ${color}`, size && `font-size: ${size}`].filter(Boolean).join('; '));
  });
  return doc.body.innerHTML;
};
