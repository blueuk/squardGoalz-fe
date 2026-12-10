import Icon from './Icon';
import Select from './Select';
import type { PostPollData } from './postTypes';

export const OPTION_MIN = 2;
export const OPTION_MAX = 10;
const pad = (n: number) => String(n).padStart(2, '0');

export interface PollDraft {
  question: string;
  options: string[];
  anonymous: boolean;
  multiple: boolean;
  hide_result: boolean;
  date: string; // YYYY-MM-DD (한국시간)
  hour: string;
  minute: string; // 10분 단위
}

// 새 투표: 일주일 뒤 밤 9시 마감
export const newPoll = (): PollDraft => ({
  question: '', options: ['', ''], anonymous: false, multiple: false, hide_result: false,
  date: new Date(Date.now() + (9 + 24 * 7) * 3600 * 1000).toISOString().slice(0, 10), hour: '21', minute: '00',
});

export const toDraft = (p: PostPollData): PollDraft => ({
  question: p.question, options: p.options.map(o => o.content), anonymous: p.anonymous, multiple: p.multiple, hide_result: p.hide_result,
  date: p.end_dt.slice(0, 10), hour: p.end_dt.slice(11, 13), minute: p.end_dt.slice(14, 16),
});

export const toPayload = ({ date, hour, minute, ...rest }: PollDraft) => ({
  ...rest, options: rest.options.filter(o => o.trim()), end_dt: `${date}T${hour}:${minute}:00`,
});

export const pollReady = (p: PollDraft) => !!p.question.trim() && !!p.date && p.options.filter(o => o.trim()).length >= OPTION_MIN;

// 글쓰기 화면의 투표 만들기. locked: 이미 투표한 사람이 있어 종료 시간만 바꿀 수 있음
export default function PostPollForm({ poll, locked, onChange, onRemove }: {
  poll: PollDraft;
  locked: boolean;
  onChange: (poll: PollDraft) => void;
  onRemove: () => void;
}) {
  const set = (part: Partial<PollDraft>) => onChange({ ...poll, ...part });
  const setOption = (i: number, text: string) => set({ options: poll.options.map((o, j) => (j === i ? text : o)) });

  return (
    <fieldset className="poll-form">
      <legend className="post-sr">투표</legend>
      <div className="poll-form-head">
        <b>투표</b>
        {!locked && <button type="button" className="ui-btn ui-btn-text is-danger" onClick={onRemove}>투표 빼기</button>}
      </div>
      {locked && <p className="poll-note">이미 투표한 사람이 있어 종료 시간만 바꿀 수 있습니다.</p>}

      <input className="ui-input" aria-label="투표 질문" placeholder="투표 질문" maxLength={100} disabled={locked} value={poll.question} onChange={e => set({ question: e.target.value })} />

      <div className="ui-seg" role="radiogroup" aria-label="투표 공개 방식">
        {[{ on: false, name: '실명 투표' }, { on: true, name: '익명 투표' }].map(t => (
          <button key={t.name} type="button" role="radio" aria-checked={poll.anonymous === t.on} disabled={locked} onClick={() => set({ anonymous: t.on })}>{t.name}</button>
        ))}
      </div>
      <p className="poll-note">{poll.anonymous ? '누가 투표했는지 작성자와 관리자에게도 보이지 않습니다.' : '누가 무엇을 골랐는지 이름이 보입니다.'}</p>

      {poll.options.map((o, i) => (
        <div key={i} className="poll-form-option">
          <input className="ui-input" aria-label={`항목 ${i + 1}`} placeholder={`항목 ${i + 1}`} maxLength={50} disabled={locked} value={o} onChange={e => setOption(i, e.target.value)} />
          {!locked && poll.options.length > OPTION_MIN && (
            <button type="button" className="ui-btn ui-btn-icon ui-btn-neutral" aria-label={`항목 ${i + 1} 지우기`} onClick={() => set({ options: poll.options.filter((_, j) => j !== i) })}>
              <Icon name="x" size={16} />
            </button>
          )}
        </div>
      ))}
      {!locked && poll.options.length < OPTION_MAX && (
        <button type="button" className="ui-btn ui-btn-md ui-btn-secondary" onClick={() => set({ options: [...poll.options, ''] })}>
          <Icon name="plus" size={16} />항목 추가 ({poll.options.length}/{OPTION_MAX})
        </button>
      )}

      <div className="post-chips">
        <button type="button" className="ui-chip" aria-pressed={poll.multiple} disabled={locked} onClick={() => set({ multiple: !poll.multiple })}>여러 개 선택</button>
        <button type="button" className="ui-chip" aria-pressed={poll.hide_result} disabled={locked} onClick={() => set({ hide_result: !poll.hide_result })}>마감 전 결과 숨기기</button>
      </div>

      <div className="poll-form-head"><b>종료 일시</b></div>
      <div className="poll-form-end">
        <input className="ui-input" type="date" aria-label="종료일" value={poll.date} onChange={e => set({ date: e.target.value })} />
        <Select aria-label="종료 시" value={poll.hour} onChange={e => set({ hour: e.target.value })}>
          {Array.from({ length: 24 }, (_, h) => <option key={h} value={pad(h)}>{`${pad(h)}시`}</option>)}
        </Select>
        <Select aria-label="종료 분" value={poll.minute} onChange={e => set({ minute: e.target.value })}>
          {[0, 10, 20, 30, 40, 50].map(m => <option key={m} value={pad(m)}>{`${pad(m)}분`}</option>)}
        </Select>
      </div>
    </fieldset>
  );
}
