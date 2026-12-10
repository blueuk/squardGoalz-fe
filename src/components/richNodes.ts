import { Node } from '@tiptap/core';
import Blockquote from '@tiptap/extension-blockquote';
import { ListItem } from '@tiptap/extension-list';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { BackgroundColor, Color, FontSize, TextStyle } from '@tiptap/extension-text-style';
import { IMAGE_SRC, YOUTUBE_ID, toLink } from './richText';

// 앱 서버에 올린 사진만 (다른 사이트 사진 주소는 본문에 들어오지 않음)
const PostImage = Node.create({
  name: 'postImage',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ src: { default: null } }),
  parseHTML: () => [{ tag: 'img[src]', getAttrs: el => (IMAGE_SRC.test(el.getAttribute('src') ?? '') ? null : false) }],
  renderHTML: ({ HTMLAttributes }) => ['img', { src: HTMLAttributes.src }],
});

// 유튜브: 저장은 영상 번호만, 글쓰기 화면에서는 썸네일로 보여줌
const PostVideo = Node.create({
  name: 'postVideo',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ id: { default: null, parseHTML: el => el.getAttribute('data-youtube'), renderHTML: a => ({ 'data-youtube': a.id }) } }),
  parseHTML: () => [{ tag: 'div[data-youtube]', getAttrs: el => (YOUTUBE_ID.test(el.getAttribute('data-youtube') ?? '') ? null : false) }],
  renderHTML: ({ HTMLAttributes }) => ['div', HTMLAttributes],
  addNodeView: () => ({ node }) => {
    const dom = document.createElement('div');
    dom.className = 'rich-video';
    const img = document.createElement('img');
    img.src = `https://i.ytimg.com/vi/${node.attrs.id}/hqdefault.jpg`;
    img.alt = '유튜브 영상';
    dom.append(img);
    return { dom };
  },
});

// 서버가 저장하는 서식만 켬. 인용구와 목록 안에는 문단만 (목록 속 목록 없음)
export const EXTENSIONS = [
  StarterKit.configure({
    heading: false, code: false, codeBlock: false, blockquote: false, listItem: false, trailingNode: false,
    link: { openOnClick: false, autolink: false, linkOnPaste: false, isAllowedUri: url => !!url && toLink(url) === url, HTMLAttributes: { target: null, rel: null, class: null } },
  }),
  Blockquote.extend({ content: 'paragraph+' }),
  ListItem.extend({ content: 'paragraph' }),
  TextStyle, Color, BackgroundColor, FontSize,
  TextAlign.configure({ types: ['paragraph'], alignments: ['left', 'center', 'right'] }),
  PostImage,
  PostVideo,
];
