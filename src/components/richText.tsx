import type { CSSProperties, ReactNode } from 'react';

// 게시글 본문 서식. 값은 백엔드 teamPost/richText.py 와 같아야 함 (서버가 이 값만 남김)
export const TEXT_COLORS = [
  { value: '#6b7684', name: '회색' },
  { value: '#d92d3b', name: '빨강' },
  { value: '#b25e00', name: '주황' },
  { value: '#15904a', name: '초록' },
  { value: '#1b64da', name: '파랑' },
  { value: '#7c3aed', name: '보라' },
];
export const BACKGROUND_COLORS = [
  { value: '#fff3bf', name: '노랑' },
  { value: '#ffe0e3', name: '분홍' },
  { value: '#ffe8cc', name: '주황' },
  { value: '#d3f9d8', name: '초록' },
  { value: '#d0ebff', name: '파랑' },
  { value: '#e9ddff', name: '보라' },
];
export const TEXT_SIZES = [
  { value: '13px', name: '작게' },
  { value: null, name: '보통' },
  { value: '20px', name: '크게' },
  { value: '24px', name: '더 크게' },
  { value: '30px', name: '제일 크게' },
];

const toHex = (color: string) => {
  const rgb = color.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
  return rgb ? `#${rgb.slice(1).map(n => Number(n).toString(16).padStart(2, '0')).join('')}` : color.toLowerCase();
};
const allowed = (list: { value: string | null }[], value: string) => (list.some(i => i.value === value) ? value : undefined);

// 허용한 색·배경색·크기만 읽음
const readStyle = (el: HTMLElement) => ({
  color: allowed(TEXT_COLORS, toHex(el.style.color)),
  background: allowed(BACKGROUND_COLORS, toHex(el.style.backgroundColor)),
  size: allowed(TEXT_SIZES, el.style.fontSize),
});

// 본문에 넣을 수 있는 주소만
export const imageSrc = (seq: number) => `/team_post/image/${seq}`;
export const IMAGE_SRC = /^\/team_post\/image\/[1-9]\d{0,8}$/;
export const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const LINK = /^https?:\/\/[^\s<>"']{1,500}$/i;

// 입력한 주소 정리: https:// 를 빼고 써도 됨. 쓸 수 없는 주소면 null
export const toLink = (input: string): string | null => {
  const text = input.trim();
  const url = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  if (!LINK.test(url)) return null;
  try { return new URL(url).hostname.includes('.') ? url : null; } catch { return null; }
};

// 유튜브 주소(일반·짧은 주소·쇼츠·라이브)에서 영상 번호
export const toYoutubeId = (input: string): string | null => {
  const link = toLink(input);
  if (!link) return null;
  const url = new URL(link);
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const id = host === 'youtu.be' ? url.pathname.split('/')[1]
    : host === 'youtube.com' ? url.searchParams.get('v') ?? url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1]
    : null;
  return id && YOUTUBE_ID.test(id) ? id : null;
};

// 글 속 인터넷 주소를 누를 수 있는 링크로 (http·https 만)
const URL_RE = /(https?:\/\/[^\s<>"']+)/g;
const anchor = (key: number, href: string, children: ReactNode) => <a key={key} href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
export const linkify = (text: string): ReactNode => text.split(URL_RE).map((part, i) => (i % 2 ? anchor(i, part, part) : part));

function toNode(node: Node, key: number, inLink = false): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return <span key={key}>{inLink ? node.textContent : linkify(node.textContent ?? '')}</span>;
  if (!(node instanceof HTMLElement)) return null;
  const href = node.tagName === 'A' ? node.getAttribute('href') ?? '' : '';
  const children = Array.from(node.childNodes).map((n, i) => toNode(n, i, inLink || !!href));
  switch (node.tagName) {
    case 'P': {
      const align = node.style.textAlign;
      return <p key={key} style={align === 'center' || align === 'right' ? { textAlign: align } : undefined}>{children.length ? children : <br />}</p>;
    }
    case 'BR': return <br key={key} />;
    case 'STRONG': return <strong key={key}>{children}</strong>;
    case 'EM': return <em key={key}>{children}</em>;
    case 'U': return <u key={key}>{children}</u>;
    case 'S': return <s key={key}>{children}</s>;
    case 'UL': return <ul key={key}>{children}</ul>;
    case 'OL': return <ol key={key}>{children}</ol>;
    case 'LI': return <li key={key}>{children}</li>;
    case 'BLOCKQUOTE': return <blockquote key={key}>{children}</blockquote>;
    case 'HR': return <hr key={key} />;
    case 'A': return LINK.test(href) ? anchor(key, href, children) : <span key={key}>{children}</span>;
    case 'IMG': {
      const src = node.getAttribute('src') ?? '';
      return IMAGE_SRC.test(src) ? <img key={key} src={src} alt="글에 넣은 사진" /> : null;
    }
    case 'DIV': {
      const id = node.dataset.youtube ?? '';
      return YOUTUBE_ID.test(id) ? (
        <iframe key={key} className="post-video" src={`https://www.youtube-nocookie.com/embed/${id}`} title="유튜브 영상" loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
      ) : null;
    }
    case 'SPAN': {
      const { color, background, size } = readStyle(node);
      const style: CSSProperties = { color, backgroundColor: background, fontSize: size && `calc(${size} * var(--scale-factor, 1))` };
      return <span key={key} style={style}>{children}</span>;
    }
    default: return null;
  }
}

// 본문 보기. HTML 을 화면에 그대로 넣지 않고 허용한 서식만 React 요소로 다시 만듦
// (DOMParser 문서에서는 스크립트가 실행되지 않음)
export function RichContent({ content, html }: { content: string; html: boolean }) {
  if (!html) return <div className="post-content is-text">{linkify(content)}</div>;
  const doc = new DOMParser().parseFromString(content, 'text/html');
  return <div className="post-content">{Array.from(doc.body.childNodes).map((n, i) => toNode(n, i))}</div>;
}

// 서식 없는 예전 글을 에디터에서 열 때
export const textToHtml = (text: string) => text.split('\n')
  .map(line => `<p>${line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`).join('');

// 다른 곳에서 복사해 붙일 때: 저장되지 않을 색·크기·주소는 붙이는 순간 빼서 보이는 대로 저장되게 함
export const cleanPasted = (html: string) => {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.body.querySelectorAll<HTMLElement>('[style]').forEach(el => {
    const { color, background, size } = readStyle(el);
    const align = ['center', 'right'].includes(el.style.textAlign) && el.style.textAlign;
    // el.style 로 넣으면 rgb() 로 바뀌어 서식 버튼 표시와 맞지 않으므로 글자 그대로 넣음
    el.setAttribute('style', [color && `color: ${color}`, background && `background-color: ${background}`, size && `font-size: ${size}`, align && `text-align: ${align}`].filter(Boolean).join('; '));
  });
  doc.body.querySelectorAll('a').forEach(a => { if (!LINK.test(a.getAttribute('href') ?? '')) a.replaceWith(...a.childNodes); });
  return doc.body.innerHTML;
};
