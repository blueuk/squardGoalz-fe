import { useEffect, useRef, useState, type ReactNode } from 'react';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import Icon, { type IconName } from './Icon';
import { showAlert } from './Dialog';
import { MAX_IMAGES, uploadPostImage } from './postImage';
import { errorText } from './postTypes';
import { EXTENSIONS } from './richNodes';
import { BACKGROUND_COLORS, TEXT_COLORS, TEXT_SIZES, cleanPasted, imageSrc, toLink, toYoutubeId } from './richText';

type Panel = 'text' | 'color' | 'block' | 'link' | 'video';
const PANELS: { key: Panel; icon: IconName; label: string }[] = [
  { key: 'text', icon: 'text-aa', label: '글자 서식' },
  { key: 'color', icon: 'palette', label: '글자색·배경색' },
  { key: 'block', icon: 'text-align-left', label: '정렬·목록' },
  { key: 'link', icon: 'link', label: '링크' },
  { key: 'video', icon: 'youtube-logo', label: '유튜브 영상' },
];
const ALIGNS: { value: 'left' | 'center' | 'right'; icon: IconName; label: string }[] = [
  { value: 'left', icon: 'text-align-left', label: '왼쪽 정렬' },
  { value: 'center', icon: 'text-align-center', label: '가운데 정렬' },
  { value: 'right', icon: 'text-align-right', label: '오른쪽 정렬' },
];

function Tool({ on, label, disabled, onClick, children }: { on?: boolean; label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    // 누를 때 본문의 선택과 자판이 풀리지 않도록 포커스를 옮기지 않음
    <button type="button" className={`rich-tool${on ? ' on' : ''}`} aria-label={label} aria-pressed={on} title={label} disabled={disabled}
      onMouseDown={e => e.preventDefault()} onClick={onClick}>
      {children}
    </button>
  );
}

const countImages = (editor: Editor) => {
  let count = 0;
  editor.state.doc.descendants(n => { if (n.type.name === 'postImage') count++; });
  return count;
};

// 본문 내용: 저장할 HTML, 글자(글자 수 세기), 사진·영상이 있는지
export interface RichValue { html: string; text: string; media: boolean }
const readValue = (editor: Editor): RichValue => {
  let media = false;
  editor.state.doc.descendants(n => { if (n.type.name === 'postImage' || n.type.name === 'postVideo') media = true; });
  return { html: editor.getHTML(), text: editor.getText({ blockSeparator: '\n' }), media };
};

// 게시글 본문 에디터 (Tiptap). initialHtml 은 처음 한 번만 씀
export default function RichEditor({ teamUid, initialHtml, onChange, onUploading }: {
  teamUid: string;
  initialHtml: string;
  onChange: (value: RichValue, changed: boolean) => void; // 처음 열렸을 때도 changed=false 로 한 번 알림
  onUploading: (uploading: boolean) => void;
}) {
  const [panel, setPanel] = useState<Panel>('text');
  const [address, setAddress] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const editor = useEditor({
    extensions: EXTENSIONS,
    content: initialHtml,
    parseOptions: { preserveWhitespace: 'full' }, // 여러 칸 띄어쓰기가 수정할 때 줄어들지 않도록
    editorProps: {
      attributes: { class: 'post-content rich-text', role: 'textbox', 'aria-label': '본문', 'aria-multiline': 'true' },
      transformPastedHTML: cleanPasted,
      // 복사한 사진 붙여넣기 · PC 에서 사진 끌어다 놓기
      handlePaste: (_, e) => insertFiles(e.clipboardData?.files),
      handleDrop: (_, e, __, moved) => !moved && insertFiles(e.dataTransfer?.files),
    },
    onUpdate: ({ editor: e }) => onChange(readValue(e), true),
  });
  // 처음 열린 본문의 글자 수를 화면에 붙은 뒤 한 번 알림
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!editor.isDestroyed) onChange(readValue(editor), false); }, [editor]);

  const now = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'), strike: e.isActive('strike'),
      bullet: e.isActive('bulletList'), ordered: e.isActive('orderedList'), quote: e.isActive('blockquote'), link: e.isActive('link'),
      align: ALIGNS.find(a => a.value !== 'left' && e.isActive({ textAlign: a.value }))?.value ?? 'left',
      color: (e.getAttributes('textStyle').color as string | undefined) ?? null,
      background: (e.getAttributes('textStyle').backgroundColor as string | undefined) ?? null,
      size: (e.getAttributes('textStyle').fontSize as string | undefined) ?? null,
      empty: e.isEmpty, undo: e.can().undo(), redo: e.can().redo(),
    }),
  });
  const run = () => editor.chain().focus();

  // 사진·영상·구분선은 지금 문단 다음에 넣고, 그 아래에서 이어 쓸 수 있게 빈 줄을 둠
  const insertBlock = (type: string, attrs?: Record<string, unknown>) => run().insertContent([{ type, attrs }, { type: 'paragraph' }]).run();

  const uploadAll = async (files: File[]) => {
    if (uploading) return;
    if (countImages(editor) + files.length > MAX_IMAGES) {
      showAlert(`사진은 글 하나에 ${MAX_IMAGES}장까지 넣을 수 있습니다.`);
      return;
    }
    setUploading(true);
    onUploading(true);
    try {
      for (const file of files) insertBlock('postImage', { src: imageSrc(await uploadPostImage(teamUid, file)) });
    } catch (err) {
      showAlert(errorText(err, err instanceof Error && !('response' in err) && /[가-힣]/.test(err.message) ? err.message : '사진을 올리지 못했습니다.'));
    } finally {
      setUploading(false);
      onUploading(false);
    }
  };
  function insertFiles(list?: FileList | null) {
    const files = Array.from(list ?? []).filter(f => f.type.startsWith('image/'));
    if (files.length) uploadAll(files);
    return files.length > 0;
  }

  const openPanel = (next: Panel) => {
    setPanel(next);
    setAddress(next === 'link' ? (editor.getAttributes('link').href as string | undefined) ?? '' : '');
  };
  const applyLink = () => {
    const href = toLink(address);
    if (!href) { showAlert('인터넷 주소를 확인해주세요.'); return; }
    if (editor.state.selection.empty && !now.link) run().insertContent([{ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }, { type: 'text', text: ' ' }]).run();
    else run().extendMarkRange('link').setLink({ href }).run();
    setAddress('');
  };
  const applyVideo = () => {
    const id = toYoutubeId(address);
    if (!id) { showAlert('유튜브 영상 주소를 확인해주세요.'); return; }
    insertBlock('postVideo', { id });
    setAddress('');
  };

  return (
    <div className="rich-editor">
      <div className="rich-toolbar" role="toolbar" aria-label="글 서식">
        <div className="rich-tabs">
          <Tool label="사진 넣기" onClick={() => fileInput.current?.click()} disabled={uploading}><Icon name="image" size={22} /></Tool>
          {PANELS.map(p => (
            <Tool key={p.key} on={panel === p.key} label={p.label} onClick={() => openPanel(p.key)}><Icon name={p.icon} size={22} /></Tool>
          ))}
          <i className="rich-divider" />
          <Tool label="실행 취소" onClick={() => run().undo().run()} disabled={!now.undo}><Icon name="arrow-u-up-left" size={20} /></Tool>
          <Tool label="다시 실행" onClick={() => run().redo().run()} disabled={!now.redo}><Icon name="arrow-u-up-right" size={20} /></Tool>
          <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={e => { insertFiles(e.target.files); e.target.value = ''; }} />
        </div>

        {panel === 'text' && (
          <div>
            <Tool on={now.bold} label="굵게" onClick={() => run().toggleBold().run()}><b>가</b></Tool>
            <Tool on={now.italic} label="기울임" onClick={() => run().toggleItalic().run()}><em>가</em></Tool>
            <Tool on={now.underline} label="밑줄" onClick={() => run().toggleUnderline().run()}><u>가</u></Tool>
            <Tool on={now.strike} label="취소선" onClick={() => run().toggleStrike().run()}><s>가</s></Tool>
            <i className="rich-divider" />
            {TEXT_SIZES.map(s => (
              <Tool key={s.name} on={now.size === s.value} label={`글자 ${s.name}`}
                onClick={() => (s.value ? run().setFontSize(s.value) : run().unsetFontSize()).run()}>
                <span style={{ fontSize: s.value ?? '16px' }}>가</span>
              </Tool>
            ))}
          </div>
        )}
        {panel === 'color' && (
          <>
            <div>
              <span className="rich-row-name">글자</span>
              <Tool on={now.color === null} label="글자색 기본" onClick={() => run().unsetColor().run()}><i className="rich-swatch" /></Tool>
              {TEXT_COLORS.map(c => (
                <Tool key={c.value} on={now.color === c.value} label={`글자색 ${c.name}`} onClick={() => run().setColor(c.value).run()}><i className="rich-swatch" style={{ background: c.value }} /></Tool>
              ))}
            </div>
            <div>
              <span className="rich-row-name">배경</span>
              <Tool on={now.background === null} label="배경색 없음" onClick={() => run().unsetBackgroundColor().run()}><i className="rich-swatch is-none" /></Tool>
              {BACKGROUND_COLORS.map(c => (
                <Tool key={c.value} on={now.background === c.value} label={`배경색 ${c.name}`} onClick={() => run().setBackgroundColor(c.value).run()}><i className="rich-swatch is-light" style={{ background: c.value }} /></Tool>
              ))}
            </div>
          </>
        )}
        {panel === 'block' && (
          <div>
            {ALIGNS.map(a => (
              <Tool key={a.value} on={now.align === a.value} label={a.label} onClick={() => (a.value === 'left' ? run().unsetTextAlign() : run().setTextAlign(a.value)).run()}><Icon name={a.icon} size={20} /></Tool>
            ))}
            <i className="rich-divider" />
            <Tool on={now.bullet} label="점 목록" onClick={() => run().toggleBulletList().run()}><Icon name="list-bullets" size={20} /></Tool>
            <Tool on={now.ordered} label="번호 목록" onClick={() => run().toggleOrderedList().run()}><Icon name="list-numbers" size={20} /></Tool>
            <Tool on={now.quote} label="인용구" onClick={() => run().toggleBlockquote().run()}><Icon name="quotes" size={20} /></Tool>
            <Tool label="구분선" onClick={() => insertBlock('horizontalRule')}><Icon name="minus" size={20} /></Tool>
          </div>
        )}
        {(panel === 'link' || panel === 'video') && (
          <div className="rich-address">
            <input className="ui-input ui-input-sm" type="url" inputMode="url" autoCapitalize="off" autoComplete="off" aria-label={panel === 'link' ? '링크 주소' : '유튜브 주소'}
              placeholder={panel === 'link' ? '링크 주소' : '유튜브 영상 주소'} value={address} onChange={e => setAddress(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); (panel === 'link' ? applyLink : applyVideo)(); } }} />
            {panel === 'link' && now.link && (
              <button type="button" className="ui-btn ui-btn-sm ui-btn-neutral" onClick={() => { run().extendMarkRange('link').unsetLink().run(); setAddress(''); }}>풀기</button>
            )}
            <button type="button" className="ui-btn ui-btn-sm ui-btn-primary" disabled={!address.trim()} onClick={panel === 'link' ? applyLink : applyVideo}>넣기</button>
          </div>
        )}
        {uploading && <p className="rich-uploading" role="status">사진을 올리는 중...</p>}
      </div>
      <div className="rich-body">
        {now.empty && <p className="rich-placeholder" aria-hidden="true">내용을 입력해주세요.</p>}
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
