// 로컬 미리보기용 가상의 팀: 선수·일정·투표·배정·능력치·입금 (실제 회원 정보 아님)
// 팀 정보 조회는 승인된 팀원만 할 수 있어 운영 서버에서 읽지 않음. 필드는 백엔드 응답과 같게 맞춤
import { DEFAULT_POSITION_WEIGHTS } from '../src/components/positionUtils';

type Row = Record<string, any>;
export const TEAM_UID = 'df743e05-9440-4c1e-bfdb-fa07159ef0c9';
const CREATED = '2026-01-01T09:00:00';

// 새로고침해도 같은 값이 나오는 난수
let state = 20261210;
const rand = () => {
  state = (state * 1103515245 + 12345) % 2147483648;
  return state / 2147483648;
};
const ymd = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

const NAMES = [
  '강예시', '고샘플', '김가상', '김보기', '남견본', '문예시', '박가상', '박샘플', '배보기', '서견본', '송예시', '신가상',
  '안샘플', '양보기', '오견본', '유예시', '윤가상', '이보기', '이샘플', '임견본', '장예시', '정가상', '조샘플', '최보기',
];
const STATUS_NAMES: Record<string, string> = { '01': '활동', '02': '부상', '03': '육아' };

export function createPreviewTeam(userid: string, admin: boolean) {
  // 미리보기 사용자: 관리자는 첫 번째, 일반은 두 번째 선수. 마지막 네 명은 계정이 연결되지 않은 선수
  const meIndex = admin ? 0 : 1;
  const members: Row[] = NAMES.map((member_name, i) => ({
    team_uid: TEAM_UID, teamname: '풋고추FC', member_uid: `preview-member-${i + 1}`, member_name,
    user_id: i === meIndex ? userid : i < NAMES.length - 4 ? `preview-account-${i + 1}` : null,
    sign_dt: `2024${String(1 + (i % 12)).padStart(2, '0')}01090000`, gender_cd: '01',
    status_cd: i === 7 ? '02' : i % 9 === 5 ? '03' : '01', terminate_dt: null, create_id: 'preview', create_dt: CREATED,
  }));
  const me = members[meIndex];

  // 오늘 기준 지난 토요일 20번과 앞으로 3번
  const today = new Date();
  const todayStr = ymd(today);
  const saturday = (week: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + ((6 - today.getDay() + 7) % 7) + week * 7);
  const schedules: Row[] = Array.from({ length: 23 }, (_, i) => ({
    vote_seq: i + 1, team_uid: TEAM_UID, play_date: ymd(saturday(i - 20)), play_start_time: '07:00', play_end_time: '09:00',
    play_location: i % 6 === 4 ? '다산풋살장' : '월문3리 풋살구장', vote_period_from: '', vote_period_to: '', vote_end_yn: 'N', create_id: 'preview', create_dt: CREATED,
  }));

  // 투표: 선수마다 참석 성향이 다름. 12번째 경기는 미진행
  const habits = members.map((_, i) => (i === 2 ? 1 : i === 11 ? 0.05 : 0.45 + rand() * 0.45));
  const votes: Row[] = schedules.flatMap(s => members.map((m, i) => {
    const r = rand();
    const vote_cd = s.vote_seq === 12 ? '04' : r < habits[i] ? '02' : r < habits[i] + (1 - habits[i]) * 0.6 ? '03' : '01';
    return { vote_seq: s.vote_seq, team_uid: TEAM_UID, play_date: s.play_date, play_start_time: '07:00', play_end_time: '09:00', member_uid: m.member_uid, vote_cd, create_id: 'preview', create_dt: CREATED };
  }));

  // 배정: 지난 경기 5번과 가장 가까운 경기. 참석자를 3팀으로 나눔
  const next = schedules.find(s => s.play_date >= todayStr)!;
  const arranges: Row[] = schedules.filter(s => s.vote_seq <= next.vote_seq && s.vote_seq > next.vote_seq - 6).flatMap(s => {
    const players = votes.filter(v => v.vote_seq === s.vote_seq && v.vote_cd === '02')
      .map(v => ({ v, r: rand() })).sort((a, b) => a.r - b.r).slice(0, 15);
    return players.map(({ v }, i) => ({
      team_uid: TEAM_UID, vote_seq: s.vote_seq, member_uid: v.member_uid, member_name: members.find(m => m.member_uid === v.member_uid)!.member_name,
      merc_yn: 'N', team_no: (i % 3) + 1, keeper_order: Math.floor(i / 3) + 1, play_date: s.play_date, create_id: 'preview', create_dt: CREATED,
    }));
  });

  // 능력치 28개 (0~20점)
  const scoreCodes = Object.keys(DEFAULT_POSITION_WEIGHTS.FIX).sort();
  const scores: Row[] = members.flatMap(m => {
    const level = 10 + rand() * 5;
    return scoreCodes.map(score_cd => ({
      member_uid: m.member_uid, team_uid: TEAM_UID, year: '2026', score_cd,
      score_val: Math.max(5, Math.min(20, Math.round(level + (rand() - 0.5) * 8))), create_id: 'preview', create_dt: CREATED,
    }));
  });

  const rates = () => {
    const rows = members.map(m => {
      const mine = votes.filter(v => v.member_uid === m.member_uid && v.vote_cd !== '04' && v.play_date.startsWith(todayStr.slice(0, 4)));
      const count = (cd: string) => mine.filter(v => v.vote_cd === cd).length;
      const [no_vote_count, attend_count, absent_count] = ['01', '02', '03'].map(count);
      const past = votes.filter(v => v.member_uid === m.member_uid && v.vote_cd !== '04' && v.play_date < todayStr).reverse();
      const streak = (attend: boolean) => {
        const end = past.findIndex(v => (v.vote_cd === '02') !== attend);
        return end < 0 ? past.length : end;
      };
      return {
        team_uid: TEAM_UID, member_uid: m.member_uid, member_name: m.member_name, user_id: m.user_id, status_cd: m.status_cd, code_name: STATUS_NAMES[m.status_cd],
        total_matches: mine.length, attend_count, absent_count, no_vote_count, rank_num: 0,
        attend_rate: mine.length ? Math.round((attend_count * 10000) / mine.length) / 100 : 0,
        total_score: attend_count * 3 + absent_count - no_vote_count * 2, attend_streak: streak(true), miss_streak: streak(false),
      };
    }).filter(r => r.total_matches > 0);
    const compare = (a: Row, b: Row) => b.total_score - a.total_score || b.attend_rate - a.attend_rate || b.attend_count - a.attend_count;
    rows.sort(compare);
    rows.forEach((r, i) => { r.rank_num = i && compare(rows[i - 1], r) === 0 ? rows[i - 1].rank_num : i + 1; });
    return rows;
  };

  const tables: Record<string, () => Row[]> = {
    '/team_member/search': () => members,
    '/schedule/search': () => schedules,
    '/vote/search': () => votes,
    '/teamArrange/search': () => arranges,
    '/memberScore/search': () => scores,
    '/rate/search': rates,
    '/position_point/search': () => Object.entries(DEFAULT_POSITION_WEIGHTS).flatMap(([position_cd, weights]) =>
      Object.entries(weights).map(([score_cd, position_val]) => ({ position_cd, score_cd, position_val }))),
    '/team_info/search': () => [{
      team_uid: TEAM_UID, teamname: '풋고추FC', region_cd: '41', location: '월문3리 풋살구장', start_time: '0700', end_time: '0900',
      day_cd: '06', level_cd: '07', gender_cd: '01', use_yn: 'Y', comment: '로컬 미리보기용 가상의 팀입니다.', create_id: 'preview', create_dt: CREATED,
    }],
    '/teamAccount/search': () => [
      { team_uid: TEAM_UID, team_account_seq: 1, bank_cd: '090', account_enc: '0000-00-0000001' },
      { team_uid: TEAM_UID, team_account_seq: 2, bank_cd: '021', account_enc: '000-000-000002' },
    ],
    '/payment/search': () => [
      { team_uid: TEAM_UID, payment_cd: '01', team_account_seq: 1, amount: '10000' },
      { team_uid: TEAM_UID, payment_cd: '02', team_account_seq: 2, amount: '5000' },
    ],
    // 가입 승인 대기: 명단에 같은 이름이 있는 회원과 없는 회원
    '/team_member/pending/search': () => [
      { userid: 'preview-pending-1', username: '최보기', nickname: '보기', phone: '01000009001', create_dt: '2026-12-09T20:11:00' },
      { userid: 'preview-pending-2', username: '한가상', nickname: '한가상', phone: '01000009002', create_dt: '2026-12-10T08:30:00' },
    ],
    '/user/get': () => members.filter(m => m.user_id).map((m, i) => ({
      userid: m.user_id, username: m.member_name, phone: `0100000${String(i + 1).padStart(4, '0')}`, auth_cd: m === me ? (admin ? '01' : '02') : '02',
    })),
  };

  return {
    me,
    // 가상 데이터가 있는 주소면 결과를, 아니면 undefined
    get(url: string, params: Row = {}): unknown {
      const [path, query] = url.split('?');
      const where: Row = { ...Object.fromEntries(new URLSearchParams(query)), ...params };
      if (path === '/teamArrange/next') return { schedule: next, arrangement: arranges.filter(a => a.vote_seq === next.vote_seq) };
      // 백엔드처럼 조건에 맞는 행만. 화면이 받은 값을 고쳐도 원본이 바뀌지 않게 복사
      return tables[path]?.()
        .filter(r => ['vote_seq', 'member_uid', 'userid'].every(k => where[k] == null || String(r[k]) === String(where[k])))
        .map(r => ({ ...r }));
    },
  };
}
