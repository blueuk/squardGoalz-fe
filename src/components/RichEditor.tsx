import type { ReactNode } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Color, FontSize, TextStyle } from '@tiptap/extension-text-style';
import { TEXT_COLORS, TEXT_SIZES, cleanPasted } from './richText';

// 서버가 저장하는 서식(굵게·기울임·밑줄·색·크기)만 켬
const EXTENSIONS = [
  StarterKit.configure({
    heading: false, bulletList: false, orderedList: false, listItem: false, listKeymap: false, blockquote: false,
    code: false, codeBlock: false, horizontalRule: false, strike: false, link: false, trailingNode: false,
  }),
  TextStyle, Color, FontSize,
];

function Tool({ on, label, onClick, children }: { on: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return (
    // 누를 때 본문의 선택과 자판이 풀리지 않도록 포커스를 옮기지 않음
    <button type="button" className={`rich-tool${on ? ' on' : ''}`} aria-label={label} aria-pressed={on} title={label}
      onMouseDown={e => e.preventDefault()} onClick={onClick}>
      {children}
    </button>
  );
}

// 게시글 본문 에디터 (Tiptap). initialHtml 은 처음 한 번만 씀
export default function RichEditor({ initialHtml, onChange }: {
  initialHtml: string;
  onChange: (html: string, text: string) => void;
}) {
  const editor = useEditor({
    extensions: EXTENSIONS,
    content: initialHtml,
    editorProps: {
      attributes: { class: 'post-content rich-text', role: 'textbox', 'aria-label': '본문', 'aria-multiline': 'true' },
      transformPastedHTML: cleanPasted,
    },
    onUpdate: ({ editor: e }) => onChange(e.getHTML(), e.getText({ blockSeparator: '\n' })),
  });
  const now = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'), empty: e.isEmpty,
      color: (e.getAttributes('textStyle').color as string | undefined) ?? null,
      size: (e.getAttributes('textStyle').fontSize as string | undefined) ?? null,
    }),
  });
  const run = () => editor.chain().focus();

  return (
    <div className="rich-editor">
      <div className="rich-toolbar" role="toolbar" aria-label="글 서식">
        <div>
          <Tool on={now.bold} label="굵게" onClick={() => run().toggleBold().run()}><b>가</b></Tool>
          <Tool on={now.italic} label="기울임" onClick={() => run().toggleItalic().run()}><em>가</em></Tool>
          <Tool on={now.underline} label="밑줄" onClick={() => run().toggleUnderline().run()}><u>가</u></Tool>
          <i className="rich-divider" />
          {TEXT_SIZES.map(s => (
            <Tool key={s.name} on={now.size === s.value} label={`글자 ${s.name}`}
              onClick={() => (s.value ? run().setFontSize(s.value) : run().unsetFontSize()).run()}>
              <span style={{ fontSize: s.value ?? '16px' }}>가</span>
            </Tool>
          ))}
        </div>
        <div>
          <Tool on={now.color === null} label="글자색 기본" onClick={() => run().unsetColor().run()}><i className="rich-swatch" /></Tool>
          {TEXT_COLORS.map(c => (
            <Tool key={c.value} on={now.color === c.value} label={`글자색 ${c.name}`} onClick={() => run().setColor(c.value).run()}>
              <i className="rich-swatch" style={{ background: c.value }} />
            </Tool>
          ))}
        </div>
      </div>
      <div className="rich-body">
        {now.empty && <p className="rich-placeholder" aria-hidden="true">내용을 입력해주세요.</p>}
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
