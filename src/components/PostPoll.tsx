import { useState } from 'react';
import Emoji from './Emoji';
import Icon from './Icon';
import { fullDate, type PostPollData } from './postTypes';

// 글 보기의 투표: 고르기 ↔ 결과
export default function PostPoll({ poll, busy, onVote }: {
  poll: PostPollData;
  busy: boolean;
  onVote: (optionSeqs: number[]) => Promise<boolean>;
}) {
  const voted = poll.my_options.length > 0;
  const [choosing, setChoosing] = useState(!voted);
  const [picked, setPicked] = useState<number[]>(poll.my_options);
  const [opened, setOpened] = useState<number | null>(null); // 투표한 사람 이름을 펼친 항목
  const voteView = choosing && !poll.closed;
  const top = Math.max(0, ...poll.options.map(o => o.count ?? 0));

  const toggle = (seq: number) => setPicked(prev => {
    if (prev.includes(seq)) return prev.filter(s => s !== seq);
    return poll.multiple ? [...prev, seq] : [seq];
  });
  const submit = async () => { if (await onVote(picked)) setChoosing(picked.length === 0); };

  return (
    <section className="poll" aria-label="투표">
      <div className="post-labels">
        <span className={`ui-label${poll.closed ? '' : ' is-info'}`}>{poll.closed ? '투표 마감' : '투표 중'}</span>
        {poll.anonymous && <span className="ui-label">익명</span>}
        {poll.multiple && <span className="ui-label">복수선택</span>}
      </div>
      <h4>{poll.question}</h4>
      <div className="post-meta">
        <span>{fullDate(poll.end_dt).slice(0, 16)} 마감</span>
        <span>{poll.voter_count}명 참여</span>
      </div>

      {voteView ? (
        <div className="poll-options" role={poll.multiple ? 'group' : 'radiogroup'} aria-label={poll.question}>
          {poll.options.map(o => {
            const on = picked.includes(o.option_seq);
            return (
              <button key={o.option_seq} type="button" role={poll.multiple ? 'checkbox' : 'radio'} aria-checked={on} className={`poll-option${on ? ' on' : ''}`} onClick={() => toggle(o.option_seq)}>
                <i className={poll.multiple ? 'poll-mark is-box' : 'poll-mark'}>{on && <Icon name="check" size={16} />}</i>
                <span>{o.content}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <ul className="poll-results">
          {poll.options.map(o => {
            const mine = poll.my_options.includes(o.option_seq);
            const pct = poll.voter_count && o.count ? Math.round((o.count / poll.voter_count) * 100) : 0;
            const open = opened === o.option_seq;
            const row = (
              <>
                <span className="poll-result-row">
                  {poll.closed && top > 0 && o.count === top && <Emoji char="👑" label="1위" />}
                  <span>{o.content}</span>
                  {mine && <Icon name="check" size={16} title="내가 고른 항목" />}
                  {o.count !== null && <b>{o.count}명 · {pct}%</b>}
                  {o.voters.length > 0 && <Icon name="caret-down" size={16} className={open ? 'poll-caret is-open' : 'poll-caret'} />}
                </span>
                {o.count !== null && <i className="poll-bar"><i style={{ width: `${pct}%` }} /></i>}
              </>
            );
            return (
              <li key={o.option_seq} className={mine ? 'mine' : undefined}>
                {/* 실명 투표는 항목을 누르면 투표한 사람이 보임 */}
                {o.voters.length > 0
                  ? <button type="button" aria-expanded={open} onClick={() => setOpened(open ? null : o.option_seq)}>{row}</button>
                  : row}
                {open && o.voters.length > 0 && <p>{o.voters.join(', ')}</p>}
              </li>
            );
          })}
        </ul>
      )}
      {!poll.result_visible && <p className="poll-note">결과는 마감 후에 공개됩니다.</p>}

      {!poll.closed && (
        <div className="poll-actions">
          {voteView ? (
            <>
              <button type="button" className="ui-btn ui-btn-md ui-btn-primary" onClick={submit} disabled={busy || (!voted && picked.length === 0)}>
                {voted && picked.length === 0 ? '투표 취소' : '투표하기'}
              </button>
              {(voted || poll.result_visible) && (
                <button type="button" className="ui-btn ui-btn-md ui-btn-neutral" onClick={() => { setPicked(poll.my_options); setChoosing(false); }}>{poll.result_visible ? '결과 보기' : '내 투표 보기'}</button>
              )}
            </>
          ) : (
            <button type="button" className="ui-btn ui-btn-md ui-btn-neutral" onClick={() => setChoosing(true)}>{voted ? '다시 투표하기' : '투표하러 가기'}</button>
          )}
        </div>
      )}
    </section>
  );
}
