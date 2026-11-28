import type { ReactNode } from 'react';
import orangeTeam from '../img/orangeTeam.png';
import greenTeam from '../img/greenTeam.png';
import blueTeam from '../img/blueTeam.png';
import pinkTeam from '../img/pinkTeam.png';
import './HomeMatchCard.css';

// 팀 조끼 색 (team_no 1~4 순서). 홈 배정 카드와 일정 탭 배정 이력이 같이 씀
export const TEAM_STYLES = [
  { name: '주황', img: orangeTeam, color: '#ff6b1a' },
  { name: '형광', img: greenTeam, color: '#2ecc71' },
  { name: '블루', img: blueTeam, color: '#3182f6' },
  { name: '핑크', img: pinkTeam, color: '#ff5c9a' },
];

export interface TeamRow {
  member_uid: string;
  member_name?: string | null;
  team_no?: number | null;
  keeper_order?: number | null;
}

interface Props<T extends TeamRow> {
  members: T[];
  renderStats?: (teamMembers: T[]) => ReactNode; // 팀 이름 아래 한 줄 (미리보기 포지션 구성)
  renderBadge?: (member: T) => ReactNode; // 이름 앞 표시 (미리 지정 핀)
}

// 배정된 팀: 팀별 칸 + 조끼 번호(키퍼 순번) + 이름
export default function ArrangedTeams<T extends TeamRow>({ members, renderStats, renderBadge }: Props<T>) {
  const teamNos = [...new Set(members.map(m => m.team_no ?? 1))].sort((a, b) => a - b);
  return (
    <div className="arrange-teams">
      {teamNos.map(no => {
        const style = TEAM_STYLES[no - 1] ?? TEAM_STYLES[0];
        const teamMembers = members.filter(m => (m.team_no ?? 1) === no).sort((a, b) => (a.keeper_order ?? 0) - (b.keeper_order ?? 0));
        return (
          <div key={no} className="arrange-team" style={{ borderTopColor: style.color }}>
            <div className="arrange-team-head" style={{ color: style.color }}>
              {style.name}팀 <span className="arrange-team-count">{teamMembers.length}명</span>
            </div>
            {renderStats && <div className="arrange-team-stats">{renderStats(teamMembers)}</div>}
            <ul className="arrange-team-list">
              {teamMembers.map(m => (
                <li key={m.member_uid}>
                  {/* 유니폼 이미지 안에 키퍼 순번 */}
                  <span className="arrange-jersey">
                    <img src={style.img} alt="" />
                    <span className="arrange-jersey-no">{m.keeper_order}</span>
                  </span>
                  <span className="arrange-name" style={{ backgroundColor: style.color }}>
                    {renderBadge?.(m)}{m.member_name}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
