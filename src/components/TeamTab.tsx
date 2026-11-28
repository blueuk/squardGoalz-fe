import { useEffect, useRef, useState } from 'react';
import api from '../api';
import RadarChart from './RadarChart';
import SoccerBallLoader from './SoccerBallLoader';
import { copyText } from './clipboard';
import { KAKAO_TEXT_LIMIT, shareKakaoText } from './kakaoShare';
import { deepLinkPath } from '../deepLink';
import { useToast } from './Toast';
import SettingsTab from './SettingsTab';
import PendingMembersCard from './PendingMembersCard';
import { usePermission } from '../permissions';
import { TYPES, type SavedMbti } from './mbtiData';
import MemberIdSlider from './MemberIdSlider';
import { profileImageUrl } from './profileImage';
import teamLogoImg from '../img/teamlogo.webp';
import './TeamTab.css';
import {
  POSITIONS,
  DEFAULT_POSITION_WEIGHTS,
  buildWeightsFromRows,
  calculatePositionScores,
  calculateRadarScores,
  getCachedPositionWeights,
  setCachedPositionWeights,
} from './positionUtils';
import Icon from './Icon';
import { showAlert, showConfirm } from './Dialog';
import Select from './Select';
import Emoji from './Emoji';

// ─── Interfaces ───────────────────────────────────────────────────────────────
interface TeamInfo {
  team_uid: string;
  teamname: string;
  region_cd: string;
  location: string;
  start_time: string;
  end_time: string;
  day_cd: string;
  level_cd: string;
  gender_cd: string;
  comment: string;
  member_count?: number;
}

interface TeamAccount {
  team_uid: string;
  team_account_seq: number;
  bank_cd: string;
  account_enc: string;
}

interface TeamMember {
  team_uid: string;
  member_uid: string;
  member_name: string;
  user_id?: string;
  status_cd?: string;
  terminate_dt?: string;
}

interface MemberScore {
  member_uid: string;
  score_cd: string;
  score_val: string;
}

interface Payment {
  team_uid: string;
  payment_cd: string;
  team_account_seq: number;
  amount: number;
}

interface CommonCd {
  code: string;
  code_name: string;
  code_seq?: number;
  reference_1?: string;
  reference_2?: string; // score_cd: 능력치 리포트 분류 (SCORE_CATEGORIES id)
}

interface ScoreItem {
  code: string;
  name: string;
  category?: string;
}

interface WeightChange {
  position_cd: string;
  score_cd: string;
  position_val: number;
}

const TEAM_UID = 'df743e05-9440-4c1e-bfdb-fa07159ef0c9';

const SCORE_CATEGORIES = [
  { id: 'physical',  title: '피지컬',     icon: '💪', color: '#3182f6', bgColor: '#e8f3ff', codes: ['001','002','003','004','015'] },
  { id: 'technique', title: '기술 & 공격', icon: '⚽', color: '#f04452', bgColor: '#fce8e6', codes: ['018','021','022','023','024','025','026'] },
  { id: 'defense',   title: '수비',       icon: '🛡️', color: '#2ecc71', bgColor: '#e6f4ea', codes: ['010','011','012','013','014','016','017'] },
  { id: 'mental',    title: '멘탈 & 센스', icon: '🧠', color: '#ff9500', bgColor: '#fff8e6', codes: ['005','006','007','008','009','019','020','027','028'] },
];

const STAT_NAMES: Record<string, string> = {
  '001':'몸싸움','002':'균형감','003':'체력','004':'스피드','005':'리더십','006':'의사소통',
  '007':'집중력','008':'대담성','009':'침착성','010':'일대일수비','011':'수비지원',
  '012':'수비위치선정','013':'대인마크','014':'가로채기','015':'반사신경','016':'공중볼처리',
  '017':'태클','018':'일대일돌파','019':'연계플레이','020':'공격위치선정','021':'슛파워',
  '022':'슛정확도','023':'패스','024':'롱패스','025':'패스정확도','026':'드리블',
  '027':'시야','028':'일관성',
};

// 기본 분류에 속하지 않는 추가 항목용
const ETC_CATEGORY = { id: 'etc', title: '기타', icon: '📌', color: '#4e5968', bgColor: '#f2f4f6', codes: [] as string[] };

const CATEGORY_OPTIONS = [...SCORE_CATEGORIES, ETC_CATEGORY].map(c => ({ id: c.id, title: c.title }));

const NEW_SCORE_ITEM_DEFAULT = 10;

type SubTab = 'INFO' | 'SQUAD' | 'SETTINGS';
const SUB_TAB_LABELS: Record<SubTab, string> = { INFO: '팀관리', SQUAD: '선수단', SETTINGS: '설정' };

const formatPhone = (p: string) => {
  const d = p.replace(/\D/g, '');
  if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return p;
};

// 입금 안내 예금주 (공개 화면·공유 문구용으로 가운데 글자 마스킹)
const getAccountHolder = (paymentCd: string) => (paymentCd === '01' ? '이*범' : '강*지');

// ─── Position Labels Component ────────────────────────────────────────────────
// [FIX] : 파란색, [PIV] : 빨간색, [ALA] : 초록색, [GOL] : 노란색, [CEN] : 보라색
// 하얀색 글자색에 포지션별 바탕색, 가장 높은 점수 포지션 라벨 앞에 별(★) 표시
export function PositionLabels({
  memberScoreList,
  positionWeights
}: {
  memberScoreList: MemberScore[];
  positionWeights: Record<string, Record<string, number>>;
}) {
  const results = calculatePositionScores(memberScoreList, positionWeights);

  return (
    <div className="position-labels">
      {results.map(pos => (
        <span
          key={pos.code}
          className={`ui-label is-solid position-label${pos.isHighest ? ' is-top' : ''}`}
          style={{ backgroundColor: pos.bgColor }}
          title={`${pos.name} (${pos.abbr})`}
        >
          {pos.isHighest ? '★ ' : ''}{pos.name} {pos.score.toFixed(1)}
        </span>
      ))}
    </div>
  );
}

// ─── Weight Editor Component ──────────────────────────────────────────────────
const WEIGHT_EPSILON = 1e-6;

function WeightEditor({
  weights,
  scoreItems,
  onSave,
  onAddItem,
  onDeleteItem,
  onClose,
  isSaving
}: {
  weights: Record<string, Record<string, number>>;
  scoreItems: ScoreItem[];
  onSave: (changes: WeightChange[], nextWeights: Record<string, Record<string, number>>) => void;
  onAddItem: (name: string, category: string) => Promise<string | null>;
  onDeleteItem: (item: ScoreItem) => Promise<boolean>;
  onClose: () => void;
  isSaving: boolean;
}) {
  const [localWeights, setLocalWeights] = useState<Record<string, Record<string, number>>>(
    JSON.parse(JSON.stringify(weights))
  );
  // 입력 중인 문자열 (예: "0." 처럼 아직 숫자가 완성되지 않은 값 유지용)
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [activePos, setActivePos] = useState('FIX');
  const [newItemName, setNewItemName] = useState('');
  const [newItemCategory, setNewItemCategory] = useState(ETC_CATEGORY.id);
  const [isItemBusy, setIsItemBusy] = useState(false);

  const updateWeight = (pos: string, code: string, val: string) => {
    setDrafts(prev => ({ ...prev, [`${pos}:${code}`]: val }));
    const num = parseFloat(val);
    setLocalWeights(prev => ({
      ...prev,
      [pos]: { ...prev[pos], [code]: isNaN(num) ? 0 : num }
    }));
  };

  const getTotal = (pos: string) => {
    const sum = scoreItems.reduce((acc, item) => acc + (localWeights[pos]?.[item.code] ?? 0), 0);
    return Math.round(sum * 10000) / 10000;
  };

  const isChanged = (pos: string, code: string) =>
    Math.abs((localWeights[pos]?.[code] ?? 0) - (weights[pos]?.[code] ?? 0)) > WEIGHT_EPSILON;

  // 저장 대상: 원본과 값이 달라진 항목만
  const changes: WeightChange[] = [];
  POSITIONS.forEach(pos => {
    scoreItems.forEach(item => {
      if (isChanged(pos.code, item.code)) {
        changes.push({ position_cd: pos.code, score_cd: item.code, position_val: localWeights[pos.code]?.[item.code] ?? 0 });
      }
    });
  });

  const currentTotal = getTotal(activePos);
  const isTotalValid = Math.abs(currentTotal - 1) < 0.005;

  const handleSaveClick = () => {
    if (changes.length === 0) {
      showAlert('변경된 가중치가 없습니다.');
      return;
    }
    // 모든 포지션의 가중치 합계가 1인지 검증
    for (const pos of POSITIONS) {
      const tot = getTotal(pos.code);
      if (Math.abs(tot - 1) >= 0.005) {
        showAlert(`[${pos.name} (${pos.code})] 포지션의 가중치 총합이 1.0이어야 합니다. (현재: ${tot.toFixed(4)})\n가중치를 조정한 후 다시 저장해주세요.`);
        setActivePos(pos.code);
        return;
      }
    }
    onSave(changes, localWeights);
  };

  const handleAddItemClick = async () => {
    const name = newItemName.trim();
    if (!name || isItemBusy) return;
    if (scoreItems.some(item => item.name === name)) {
      showAlert(`이미 존재하는 항목입니다: ${name}`);
      return;
    }
    setIsItemBusy(true);
    const newCode = await onAddItem(name, newItemCategory);
    setIsItemBusy(false);
    if (!newCode) return;
    // 새 항목은 모든 포지션 가중치 0으로 시작 (총합 유지)
    setLocalWeights(prev => {
      const next = { ...prev };
      POSITIONS.forEach(pos => { next[pos.code] = { ...next[pos.code], [newCode]: 0 }; });
      return next;
    });
    setNewItemName('');
  };

  const handleDeleteItemClick = async (item: ScoreItem) => {
    if (isItemBusy) return;
    setIsItemBusy(true);
    const ok = await onDeleteItem(item);
    setIsItemBusy(false);
    if (!ok) return;
    setLocalWeights(prev => {
      const next = { ...prev };
      Object.keys(next).forEach(pos => {
        const { [item.code]: _removed, ...rest } = next[pos];
        next[pos] = rest;
      });
      return next;
    });
  };

  return (
    <div style={{ border: '1px solid #e5e8eb', borderRadius: '12px', padding: '16px', backgroundColor: '#f9fafb', marginTop: '12px' }}>
      <div style={{ display: 'flex', gap: '6px', marginBottom: '12px', flexWrap: 'wrap' }}>
        {POSITIONS.map(pos => {
          const tot = getTotal(pos.code);
          const valid = Math.abs(tot - 1) < 0.005;
          return (
            <button className={`ui-chip${activePos === pos.code ? ' on' : ''}`}
              key={pos.code}
              onClick={() => setActivePos(pos.code)}
            >
              {pos.name} ({pos.abbr}) {!valid && <Emoji char="⚠️" />}
            </button>
          );
        })}
      </div>

      {/* Total weight indicator */}
      <div style={{
        marginBottom: '10px',
        padding: '8px 12px',
        borderRadius: '8px',
        fontSize: '12px',
        fontWeight: 'bold',
        backgroundColor: isTotalValid ? '#e6f4ea' : '#fce8e6',
        color: isTotalValid ? '#137333' : '#c5221f',
        display: 'flex',
        flexWrap: 'wrap',
        gap: '4px 12px',
        justifyContent: 'space-between',
        alignItems: 'center'
      }}>
        <span>선택 포지션: {POSITIONS.find(p => p.code === activePos)?.name} ({activePos})</span>
        <span>가중치 총합: {currentTotal.toFixed(4)} / 1.0000 {isTotalValid ? <Emoji char="✅" /> : <Emoji char="⚠️" />}</span>
      </div>

      <div style={{ maxHeight: '300px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px', paddingRight: '4px' }}>
        {scoreItems.map(item => {
          const changed = isChanged(activePos, item.code);
          const draftKey = `${activePos}:${item.code}`;
          return (
            <div key={item.code} style={{
              display: 'flex', alignItems: 'center', gap: '8px', backgroundColor: changed ? 'var(--color-primary-tint)' : '#fff',
              padding: '6px 10px', borderRadius: '8px', border: changed ? '1px solid var(--toss-blue)' : '1px solid #f2f4f6'
            }}>
              <span style={{ fontSize: '12px', color: '#8b95a1', width: '28px', flexShrink: 0 }}>{item.code}</span>
              <span style={{ fontSize: '13px', color: '#191f28', fontWeight: 500, flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{item.name}</span>
              <input className="ui-input ui-input-sm is-number is-compact" inputMode="decimal"
                type="number"
                step="0.001"
                min="0"
                max="1"
                value={drafts[draftKey] ?? String(localWeights[activePos]?.[item.code] ?? 0)}
                onChange={e => updateWeight(activePos, item.code, e.target.value)}
                onBlur={() => setDrafts(prev => { const { [draftKey]: _done, ...rest } = prev; return rest; })} style={{ width: '84px', flexShrink: 0 }} />
              <button className="ui-btn ui-btn-icon ui-btn-danger-soft" style={{ flexShrink: 0 }}
                onClick={() => handleDeleteItemClick(item)}
                disabled={isItemBusy}
                title="항목 삭제"
              >
                <Icon name="x" size={16} />
              </button>
            </div>
          );
        })}
      </div>

      {/* Add score item */}
      <div style={{ marginTop: '12px', padding: '12px', backgroundColor: '#fff', borderRadius: '10px', border: '1px dashed var(--color-primary-border)' }}>
        <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#191f28', marginBottom: '8px' }}>
          <Icon name="plus" size={16} /> 가중치 항목 추가
          <span style={{ marginLeft: '6px', fontSize: '11px', fontWeight: 500, color: '#8b95a1' }}>
            (모든 포지션 가중치 0, 선수단 전원 기본 {NEW_SCORE_ITEM_DEFAULT}점)
          </span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          <input className="ui-input ui-input-sm"
            type="text"
            placeholder="항목 이름 (예: 킥력)"
            value={newItemName}
            onChange={e => setNewItemName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleAddItemClick(); }} style={{ flex: '1 1 8rem', minWidth: 0 }} />
          <Select className="ui-select ui-select-sm"
            value={newItemCategory}
            onChange={e => setNewItemCategory(e.target.value)} style={{ flex: '0 1 auto' }}>
            {CATEGORY_OPTIONS.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
          </Select>
          <button className="ui-btn ui-btn-sm ui-btn-primary" style={{ flex: '0 0 auto' }}
            onClick={handleAddItemClick}
            disabled={isItemBusy || !newItemName.trim()}
          >
            {isItemBusy ? '처리 중...' : '추가'}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
        <button className="ui-btn ui-btn-md ui-btn-neutral" style={{ flex: 1 }}
          onClick={onClose}
        >
          취소
        </button>
        <button className="ui-btn ui-btn-md ui-btn-primary" style={{ flex: 2 }}
          onClick={handleSaveClick}
          disabled={isSaving}
        >
          {isSaving ? '저장 중...' : `가중치 저장하기${changes.length > 0 ? ` (${changes.length}개 변경)` : ''}`}
        </button>
      </div>
    </div>
  );
}

// Module-level cache for common codes
let cachedCommonCodes: Record<string, CommonCd[]> | null = null;

// ─── Main Component ───────────────────────────────────────────────────────────
// ── 탈퇴자 목록 헬퍼 (terminate_dt: YYYYMMDDHHMMSS) ──────────────────────────
const nowDtString = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};
const formatDt = (dt?: string) =>
  dt && dt.length >= 8 ? `${dt.substring(0, 4)}.${dt.substring(4, 6)}.${dt.substring(6, 8)}` : '-';
// 최근 탈퇴자 순
const sortTerminated = (list: TeamMember[]) =>
  [...list].sort((a, b) => (b.terminate_dt || '').localeCompare(a.terminate_dt || ''));

export default function TeamTab({ focusPayment = false, onFocused, myMemberUid }: { focusPayment?: boolean; onFocused?: () => void; myMemberUid?: string }) {
  // 선수단 이름 검색 (포함 검색)
  const [squadQuery, setSquadQuery] = useState('');
  const [squadSearchOpen, setSquadSearchOpen] = useState(false);
  const closeSquadSearch = () => { setSquadQuery(''); setSquadSearchOpen(false); };
  const { can } = usePermission();
  const canTeamEdit = can('team.edit');
  const canPaymentEdit = can('payment.edit');
  const canWeight = can('weight.manage');
  const canMember = can('member.manage');
  const canTerminated = can('member.terminated');
  const canScoreEdit = can('score.edit');
  const canScoreView = can('score.view') || canScoreEdit; // 수정하려면 수치가 보여야 함
  const canAuth = can('auth.manage');
  const [subTab, setSubTab] = useState<SubTab>('INFO');
  const [teamInfo, setTeamInfo] = useState<TeamInfo | null>(null);
  const [teamAccounts, setTeamAccounts] = useState<TeamAccount[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  // 선수단 카드 순서: 검색어가 이름에 들어간 선수만, 로그인한 본인 카드를 맨 앞에
  const squadQ = squadQuery.trim().toLowerCase();
  const squadFiltered = squadQ ? teamMembers.filter(m => m.member_name.toLowerCase().includes(squadQ)) : teamMembers;
  const myCard = myMemberUid ? squadFiltered.find(m => m.member_uid === myMemberUid) : undefined;
  const squadList = myCard ? [myCard, ...squadFiltered.filter(m => m !== myCard)] : squadFiltered;
  const [memberScores, setMemberScores] = useState<MemberScore[]>([]);
  const [expandedMemberUid, setExpandedMemberUid] = useState<string | null>(null);

  // Score editing
  const [editingMemberUid, setEditingMemberUid] = useState<string | null>(null);
  const [editingScores, setEditingScores] = useState<Record<string, number>>({});
  const [isSavingScores, setIsSavingScores] = useState(false);

  // Common codes
  const [codeLists, setCodeLists] = useState<Record<string, CommonCd[]>>({
    bank_cd: [], payment_cd: [], region_cd: [], level_cd: [],
    day_cd: [], gender_cd: [], score_cd: [], status_cd: []
  });

  // Team info editing
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<Partial<TeamInfo>>({});

  // Payment editing
  const [isPaymentEditing, setIsPaymentEditing] = useState(false);
  const [editPayments, setEditPayments] = useState<Payment[]>([]);
  const [editAccounts, setEditAccounts] = useState<TeamAccount[]>([]);

  // Position weights
  const [positionWeights, setPositionWeights] = useState<Record<string, Record<string, number>>>(
    () => getCachedPositionWeights() || DEFAULT_POSITION_WEIGHTS
  );
  const [showWeightEditor, setShowWeightEditor] = useState(false);
  const [isSavingWeights, setIsSavingWeights] = useState(false);

  // Global loading
  const [isGlobalLoading, setIsGlobalLoading] = useState(false);
  const { toast, showToast } = useToast();
  const [loadingMessage, setLoadingMessage] = useState('');

  // Add member modal
  const [showAddMember, setShowAddMember] = useState(false);
  const [newMemberName, setNewMemberName] = useState('');
  const [isAddingMember, setIsAddingMember] = useState(false);

  // Terminated members (탈퇴자 관리 권한)
  const [terminatedMembers, setTerminatedMembers] = useState<TeamMember[]>([]);

  // 전화번호: 카카오 계정(user_id) -> 전화번호 (계정이 연결된 선수만)
  const [phoneByUser, setPhoneByUser] = useState<Record<string, string>>({});
  useEffect(() => {
    api.get('/user/get')
      .then(res => setPhoneByUser(Object.fromEntries(
        (res.data || []).filter((u: { phone?: string }) => u.phone).map((u: { userid: string; phone: string }) => [u.userid, u.phone])
      )))
      .catch(err => console.error('전화번호 조회 실패:', err));
  }, []);

  // 프로필 사진: member_uid -> 버전 (사진이 있는 선수만)
  const [photoVersions, setPhotoVersions] = useState<Record<string, string>>({});
  useEffect(() => {
    api.get('/profile/search', { params: { team_uid: TEAM_UID } })
      .then(res => setPhotoVersions(Object.fromEntries((res.data || []).map((p: { member_uid: string; version: string }) => [p.member_uid, p.version]))))
      .catch(err => console.error('프로필 사진 조회 실패:', err));
  }, []);

  // 선수 카드에서 상태를 고르는 중인 선수 (관리자)
  const [statusPickerUid, setStatusPickerUid] = useState<string | null>(null);

  // 선수 카드 펼치기 (능력치 수정 중이면 확인)
  const toggleExpanded = async (memberUid: string) => {
    if (editingMemberUid && editingMemberUid !== memberUid) {
      if (!(await showConfirm('편집 중인 내용이 저장되지 않았습니다. 다른 선수로 이동하시겠습니까?', { confirmText: '이동' }))) return;
      handleCancelEditScores();
    }
    setExpandedMemberUid(prev => (prev === memberUid ? null : memberUid));
  };

  // 풋살 MBTI: member_uid -> 대표 유형 (필드 결과 우선, 없으면 골레이)
  const [mbtiByMember, setMbtiByMember] = useState<Record<string, string>>({});

  useEffect(() => {
    api.get('/mbti/search', { params: { team_uid: TEAM_UID } })
      .then(res => {
        const map: Record<string, string> = {};
        (res.data || []).forEach((m: SavedMbti) => {
          if (m.test_type === 'field' || !map[m.member_uid]) map[m.member_uid] = m.mbti_cd;
        });
        setMbtiByMember(map);
      })
      .catch(err => console.error('풋살 MBTI 조회 실패:', err));
  }, []);

  // ── 탈퇴자 목록 로드 (탈퇴자 관리 권한) ─────────────────────────────────────
  useEffect(() => {
    if (!canTerminated) return;
    api.get(`/team_member/terminated/search?team_uid=${TEAM_UID}`)
      .then(res => setTerminatedMembers(sortTerminated(res.data || [])))
      .catch(err => console.error('탈퇴자 목록을 불러오는데 실패했습니다.', err));
  }, [canTerminated]);

  // ── Initial data load (병렬 최적화 & N+1 제거) ───────────────────────────
  useEffect(() => {
    if (teamInfo) return;

    setIsGlobalLoading(true);
    setLoadingMessage('팀 정보를 불러오는 중...');

    const loadInitialData = async () => {
      try {
        const cachedWeights = getCachedPositionWeights();

        // 8개 요청을 병렬로 동시 수행 (N+1 쿼리 및 순차 폭포수 체인 완전 제거)
        const [
          commonCdRes,
          teamInfoRes,
          memberRes,
          accountRes,
          paymentRes,
          scoreRes,
          weightRes,
        ] = await Promise.all([
          cachedCommonCodes ? Promise.resolve(null) : api.get('/common_cd/search'),
          api.get('/team_info/search?use_yn=Y'),
          api.get(`/team_member/search?team_uid=${TEAM_UID}`),
          api.get(`/teamAccount/search?team_uid=${TEAM_UID}`),
          api.get(`/payment/search?team_uid=${TEAM_UID}`),
          api.get(`/memberScore/search?team_uid=${TEAM_UID}`),
          cachedWeights ? Promise.resolve(null) : api.get('/position_point/search'),
        ]);

        // 1. 공통코드 캐싱 및 반영
        if (cachedCommonCodes) {
          setCodeLists(cachedCommonCodes);
        } else if (commonCdRes?.data) {
          const grouped: Record<string, CommonCd[]> = {
            bank_cd: [], payment_cd: [], region_cd: [], level_cd: [],
            day_cd: [], gender_cd: [], score_cd: [], status_cd: []
          };
          commonCdRes.data.forEach((item: any) => {
            if (!grouped[item.group_cd]) grouped[item.group_cd] = [];
            grouped[item.group_cd].push(item);
          });
          cachedCommonCodes = grouped;
          setCodeLists(grouped);
        }

        // 2. 포지션 가중치 캐싱 및 반영
        if (cachedWeights) {
          setPositionWeights(cachedWeights);
        } else if (weightRes?.data && weightRes.data.length > 0) {
          const loaded = buildWeightsFromRows(weightRes.data);
          setCachedPositionWeights(loaded);
          setPositionWeights(loaded);
        }

        // 3. 팀 멤버 목록
        let members: TeamMember[] = [];
        if (memberRes?.data) {
          members = memberRes.data.sort((a: any, b: any) =>
            (a.member_name || '').localeCompare(b.member_name || '')
          );
          setTeamMembers(members);
        }

        // 5. 팀 정보 세팅
        if (teamInfoRes?.data && teamInfoRes.data.length > 0) {
          const team = teamInfoRes.data[0];
          team.member_count = members.length;
          setTeamInfo(team);
        }

        // 6. 계좌, 결제, 스탯 세팅
        if (accountRes?.data) setTeamAccounts(accountRes.data);
        if (paymentRes?.data) setPayments(paymentRes.data);
        if (scoreRes?.data) setMemberScores(scoreRes.data);

      } catch (err) {
        console.error('팀 정보를 불러오는데 실패했습니다.', err);
      } finally {
        setIsGlobalLoading(false);
      }
    };

    loadInitialData();
  }, [teamInfo]);

  // ── 공유 링크로 들어오면 입금 안내로 이동 (팀 정보를 다 불러온 뒤) ──────────────
  const paymentCardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusPayment || !teamInfo || isGlobalLoading) return;
    setSubTab('INFO');
    requestAnimationFrame(() => paymentCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    onFocused?.();
  }, [focusPayment, teamInfo, isGlobalLoading, onFocused]);

  // ── 능력치(가중치) 항목: 공통코드 score_cd 기준 (없으면 기본 28개) ─────────────
  const scoreItems: ScoreItem[] = codeLists.score_cd?.length
    ? codeLists.score_cd.map(c => ({ code: c.code, name: c.code_name, category: c.reference_2 }))
    : Object.entries(STAT_NAMES).map(([code, name]) => ({ code, name }));

  const categoryOf = (item: ScoreItem) => {
    if (item.category && CATEGORY_OPTIONS.some(c => c.id === item.category)) return item.category;
    return SCORE_CATEGORIES.find(c => c.codes.includes(item.code))?.id ?? ETC_CATEGORY.id;
  };

  const reportCategories = [...SCORE_CATEGORIES, ETC_CATEGORY]
    .map(cat => ({ ...cat, codes: scoreItems.filter(item => categoryOf(item) === cat.id).map(item => item.code) }))
    .filter(cat => cat.codes.length > 0);

  const applyScoreCodes = (nextScoreCodes: CommonCd[]) => {
    setCodeLists(prev => {
      const next = { ...prev, score_cd: nextScoreCodes };
      cachedCommonCodes = next;
      return next;
    });
  };

  // ── Helper functions ──────────────────────────────────────────────────────
  const copyToClipboard = async (text: string) => {
    showToast(await copyText(text) ? '✅ 계좌번호가 복사되었습니다' : '복사에 실패했습니다');
  };

  // 카톡 공유용 입금 안내 문구
  const buildPaymentText = () => {
    const lines = ['💸 풋고추 FC 입금 안내'];
    payments.forEach(payment => {
      const account = teamAccounts.find(a => a.team_account_seq === payment.team_account_seq);
      const paymentName = getCodeName('payment_cd', payment.payment_cd) || (payment.payment_cd === '01' ? '월회비' : '지각비');
      lines.push('', `[${paymentName}] ${Number(payment.amount).toLocaleString()}원`);
      if (payment.payment_cd === '01') lines.push('(상/하반기 일시납 각 6만원)');
      if (account) {
        lines.push(`🏦 ${getCodeName('bank_cd', account.bank_cd)} ${account.account_enc}`);
        lines.push(`👤 예금주: ${getAccountHolder(payment.payment_cd)}`);
      }
    });
    return lines.join('\n');
  };

  const handleCopyPaymentText = async () => {
    showToast(await copyText(buildPaymentText()) ? '✅ 복사되었습니다. 카톡에 붙여넣어 주세요' : '복사에 실패했습니다');
  };

  // 카카오톡 공유: 메시지 버튼을 누르면 입금 안내로 바로 이동. 안 되면 복사로 대신함
  const handleKakaoSharePayment = async () => {
    const text = buildPaymentText();
    if (text.length <= KAKAO_TEXT_LIMIT) {
      try {
        await shareKakaoText(text, '입금 안내 보기', deepLinkPath('payment'));
        return;
      } catch (err) {
        console.error('카카오톡 공유 실패', err);
      }
    }
    showToast(await copyText(text) ? '카톡 공유를 열 수 없어 복사했어요. 카톡에 붙여넣어 주세요' : '공유에 실패했습니다');
  };

  const formatTime = (timeStr?: string) => {
    if (!timeStr || timeStr.length !== 4) return timeStr || '';
    return `${timeStr.substring(0, 2)}:${timeStr.substring(2, 4)}`;
  };

  const getCodeName = (group: string, codeVal?: string, useRef1?: boolean) => {
    if (!codeVal) return '';
    const item = codeLists[group]?.find(c => c.code === codeVal);
    if (!item) return codeVal;
    return (useRef1 && item.reference_1) ? item.reference_1 : item.code_name;
  };

  // ── Team info editing ─────────────────────────────────────────────────────
  const handleEditClick = () => { if (teamInfo) { setEditForm(teamInfo); setIsEditing(true); } };
  const handleCancelClick = () => setIsEditing(false);
  const handleSaveClick = async () => {
    if (!teamInfo || !editForm.team_uid) return;
    setIsGlobalLoading(true);
    setLoadingMessage('팀 정보를 저장하는 중...');
    try {
      await api.post('/team_info/update', editForm);
      setTeamInfo({ ...teamInfo, ...editForm });
      setIsEditing(false);
      showAlert('수정되었습니다.');
    } catch (err) { console.error(err); showAlert('수정에 실패했습니다.'); }
    finally { setIsGlobalLoading(false); }
  };

  // ── Payment editing ───────────────────────────────────────────────────────
  const handlePaymentEditClick = () => {
    setEditPayments(JSON.parse(JSON.stringify(payments)));
    setEditAccounts(JSON.parse(JSON.stringify(teamAccounts)));
    setIsPaymentEditing(true);
  };
  const handlePaymentCancelClick = () => setIsPaymentEditing(false);
  const handlePaymentSaveClick = async () => {
    setIsGlobalLoading(true);
    setLoadingMessage('입금 안내를 저장하는 중...');
    try {
      for (const p of editPayments) await api.post('/payment/update', p);
      for (const a of editAccounts) await api.post('/teamAccount/update', a);
      setPayments(editPayments);
      setTeamAccounts(editAccounts);
      setIsPaymentEditing(false);
      showAlert('입금 안내가 수정되었습니다.');
    } catch (err) { console.error(err); showAlert('수정에 실패했습니다.'); }
    finally { setIsGlobalLoading(false); }
  };
  const updateEditPayment = (idx: number, field: string, value: any) => {
    const arr = [...editPayments];
    arr[idx] = { ...arr[idx], [field]: value };
    setEditPayments(arr);
  };
  const updateEditAccount = (seq: number, field: string, value: any) => {
    const arr = [...editAccounts];
    const idx = arr.findIndex(a => a.team_account_seq === seq);
    if (idx !== -1) { arr[idx] = { ...arr[idx], [field]: value }; setEditAccounts(arr); }
  };

  // ── Member status ─────────────────────────────────────────────────────────
  const updateMemberStatus = async (memberUid: string, newStatusCd: string) => {
    setIsGlobalLoading(true);
    setLoadingMessage('상태를 변경하는 중...');
    try {
      await api.post('/team_member/update', { team_uid: TEAM_UID, member_uid: memberUid, status_cd: newStatusCd });
      setTeamMembers(prev => prev.map(m => m.member_uid === memberUid ? { ...m, status_cd: newStatusCd } : m));
    } catch (err) { console.error(err); showAlert('상태 변경에 실패했습니다.'); }
    finally { setIsGlobalLoading(false); }
  };

  // ── Score editing ─────────────────────────────────────────────────────────
  const handleStartEditScores = (memberUid: string) => {
    const scoresForMember = memberScores.filter(s => s.member_uid === memberUid);
    const scoreMap: Record<string, number> = {};
    scoreItems.forEach(({ code }) => {
      const found = scoresForMember.find(s => s.score_cd === code);
      scoreMap[code] = found ? parseInt(found.score_val, 10) || 13 : 13;
    });
    setEditingScores(scoreMap);
    setEditingMemberUid(memberUid);
  };
  const handleCancelEditScores = () => { setEditingMemberUid(null); setEditingScores({}); };
  const handleScoreFieldChange = (scoreCd: string, val: string) => {
    let num = parseInt(val, 10);
    if (isNaN(num)) num = 0;
    if (num < 0) num = 0;
    if (num > 20) num = 20;
    setEditingScores(prev => ({ ...prev, [scoreCd]: num }));
  };
  const handleSaveScores = async () => {
    if (!editingMemberUid || isSavingScores) return;
    setIsSavingScores(true);
    setIsGlobalLoading(true);
    setLoadingMessage('선수 능력치를 저장하는 중...');
    try {
      const promises = Object.entries(editingScores).map(async ([scoreCd, val]) => {
        try {
          await api.post('/memberScore/update', { team_uid: TEAM_UID, member_uid: editingMemberUid, year: '2026', score_cd: scoreCd, score_val: val.toString() });
        } catch (err: any) {
          if (err.response?.status === 404) {
            await api.post('/memberScore/insert', { team_uid: TEAM_UID, member_uid: editingMemberUid, year: '2026', score_cd: scoreCd, score_val: val.toString() });
          }
        }
      });
      await Promise.all(promises);
      setMemberScores(prev => {
        const without = prev.filter(s => s.member_uid !== editingMemberUid);
        const updated = Object.entries(editingScores).map(([score_cd, val]) => ({
          member_uid: editingMemberUid!, score_cd, score_val: val.toString()
        }));
        return [...without, ...updated];
      });
      showAlert('선수 능력치가 성공적으로 저장되었습니다.');
      setEditingMemberUid(null);
      setEditingScores({});
    } catch (e) {
      console.error(e); showAlert('능력치 저장에 실패했습니다.');
    } finally {
      setIsSavingScores(false);
      setIsGlobalLoading(false);
    }
  };

  // ── Reload members, scores in parallel (선수 추가 / 가입 승인 후) ──────────────
  const reloadSquad = async () => {
    const [mRes, sRes] = await Promise.all([
      api.get(`/team_member/search?team_uid=${TEAM_UID}`),
      api.get(`/memberScore/search?team_uid=${TEAM_UID}`),
    ]);
    const sorted = (mRes.data || []).sort((a: any, b: any) =>
      (a.member_name || '').localeCompare(b.member_name || '')
    );
    setTeamMembers(sorted);
    setTeamInfo(prev => (prev ? { ...prev, member_count: sorted.length } : prev));
    setMemberScores(sRes.data || []);
  };

  // ── Add member ────────────────────────────────────────────────────────────
  const handleAddMember = async () => {
    if (!newMemberName.trim() || isAddingMember) return;
    setIsAddingMember(true);
    setIsGlobalLoading(true);
    setLoadingMessage('선수를 추가하는 중...');
    try {
      await api.post('/team_member/insert', {
        members: [{ team_uid: TEAM_UID, member_name: newMemberName.trim(), status_cd: '01' }]
      });
      await reloadSquad();

      setNewMemberName('');
      setShowAddMember(false);
      showAlert(`[${newMemberName.trim()}] 선수가 추가되었습니다. (기본 능력치 13점 부여)`);
    } catch (err) { console.error(err); showAlert('선수 추가에 실패했습니다.'); }
    finally { setIsAddingMember(false); setIsGlobalLoading(false); }
  };

  // ── Terminate member (탈퇴자 목록으로 이동) ─────────────────────────────────
  const handleDeleteMember = async (member: TeamMember) => {
    if (!(await showConfirm(`[${member.member_name}] 선수를 탈퇴 처리하시겠습니까?\n탈퇴자 목록으로 이동되며, 이후 복구할 수 있습니다.`, { tone: 'danger', confirmText: '탈퇴' }))) return;
    setIsGlobalLoading(true);
    setLoadingMessage('선수를 탈퇴 처리하는 중...');
    try {
      await api.post('/team_member/terminate', { team_uid: TEAM_UID, member_uid: member.member_uid });
      setTeamMembers(prev => prev.filter(m => m.member_uid !== member.member_uid));
      setTerminatedMembers(prev => sortTerminated([...prev, { ...member, terminate_dt: nowDtString() }]));
      if (teamInfo) setTeamInfo({ ...teamInfo, member_count: Math.max(0, (teamInfo.member_count || 1) - 1) });
      if (expandedMemberUid === member.member_uid) setExpandedMemberUid(null);
      showAlert(`[${member.member_name}] 선수가 탈퇴자 목록으로 이동되었습니다.`);
    } catch (err) { console.error(err); showAlert('선수 탈퇴 처리에 실패했습니다.'); }
    finally { setIsGlobalLoading(false); }
  };

  // ── Restore member (선수단 목록으로 복구) ──────────────────────────────────
  const handleRestoreMember = async (member: TeamMember) => {
    if (!(await showConfirm(`[${member.member_name}] 선수를 선수단으로 복구하시겠습니까?`, { confirmText: '복구' }))) return;
    setIsGlobalLoading(true);
    setLoadingMessage('선수를 복구하는 중...');
    try {
      await api.post('/team_member/restore', { team_uid: TEAM_UID, member_uid: member.member_uid });
      setTerminatedMembers(prev => prev.filter(m => m.member_uid !== member.member_uid));
      setTeamMembers(prev => [...prev, { ...member, terminate_dt: undefined }].sort((a, b) =>
        (a.member_name || '').localeCompare(b.member_name || '')
      ));
      if (teamInfo) setTeamInfo({ ...teamInfo, member_count: (teamInfo.member_count || 0) + 1 });
      showAlert(`[${member.member_name}] 선수가 복구되었습니다.`);
    } catch (err) { console.error(err); showAlert('선수 복구에 실패했습니다.'); }
    finally { setIsGlobalLoading(false); }
  };

  // ── Purge member (완전 삭제) ───────────────────────────────────────────────
  const handlePurgeMember = async (member: TeamMember) => {
    if (!(await showConfirm(`[${member.member_name}] 선수를 완전 삭제하시겠습니까?\n능력치, 투표, 기록 데이터가 모두 삭제되며 되돌릴 수 없습니다.`, { tone: 'danger', confirmText: '완전 삭제' }))) return;
    setIsGlobalLoading(true);
    setLoadingMessage('선수를 완전 삭제하는 중...');
    try {
      await api.post('/team_member/delete', { team_uid: TEAM_UID, member_uid: member.member_uid });
      setTerminatedMembers(prev => prev.filter(m => m.member_uid !== member.member_uid));
      setMemberScores(prev => prev.filter(s => s.member_uid !== member.member_uid));
      showAlert(`[${member.member_name}] 선수가 완전 삭제되었습니다.`);
    } catch (err) { console.error(err); showAlert('선수 완전 삭제에 실패했습니다.'); }
    finally { setIsGlobalLoading(false); }
  };

  // ── Position weight save ──────────────────────────────────────────────────
  const handleSaveWeights = async (changes: WeightChange[], weights: Record<string, Record<string, number>>) => {
    setIsSavingWeights(true);
    setIsGlobalLoading(true);
    setLoadingMessage('포지션 가중치를 저장하는 중...');
    try {
      // 변경된 항목만 전송
      await api.post('/position_point/bulk_upsert', { items: changes });
      setCachedPositionWeights(weights);
      setPositionWeights(weights);
      setShowWeightEditor(false);
      showAlert(`포지션 가중치 ${changes.length}개가 저장되었습니다.`);
    } catch (err) { console.error(err); showAlert('가중치 저장에 실패했습니다.'); }
    finally {
      setIsSavingWeights(false);
      setIsGlobalLoading(false);
    }
  };

  // ── Score item add / delete ───────────────────────────────────────────────
  const handleAddScoreItem = async (name: string, category: string): Promise<string | null> => {
    if (!(await showConfirm(`[${name}] 가중치 항목을 추가하시겠습니까?\n모든 포지션 가중치는 0으로 시작하고, 선수단 전원에게 기본 ${NEW_SCORE_ITEM_DEFAULT}점이 부여됩니다.`, { confirmText: '추가' }))) return null;
    setIsGlobalLoading(true);
    setLoadingMessage('가중치 항목을 추가하는 중...');
    try {
      const res = await api.post('/position_point/score_item/insert', { code_name: name, category });
      const { score_cd, code_seq, member_count } = res.data;

      applyScoreCodes([...(codeLists.score_cd || []), { code: score_cd, code_name: name, code_seq, reference_2: category }]);
      const nextWeights = { ...positionWeights };
      POSITIONS.forEach(pos => { nextWeights[pos.code] = { ...nextWeights[pos.code], [score_cd]: 0 }; });
      setCachedPositionWeights(nextWeights);
      setPositionWeights(nextWeights);

      const sRes = await api.get(`/memberScore/search?team_uid=${TEAM_UID}`);
      setMemberScores(sRes.data || []);

      showAlert(`[${name}] 항목이 추가되었습니다. (${member_count}명에게 기본 ${NEW_SCORE_ITEM_DEFAULT}점 부여)\n포지션별 가중치를 입력한 뒤 저장해주세요.`);
      return score_cd;
    } catch (err: any) {
      console.error(err);
      showAlert(err.response?.data?.detail || '가중치 항목 추가에 실패했습니다.');
      return null;
    } finally {
      setIsGlobalLoading(false);
    }
  };

  const handleDeleteScoreItem = async (item: ScoreItem): Promise<boolean> => {
    const weighted = POSITIONS.filter(pos => (positionWeights[pos.code]?.[item.code] ?? 0) > 0);
    const weightWarning = weighted.length > 0
      ? `\n가중치가 있는 포지션(${weighted.map(p => p.abbr).join(', ')})은 총합이 1.0보다 작아지므로 다시 맞춰 저장해야 합니다.`
      : '';
    if (!(await showConfirm(`[${item.name}] 항목을 삭제하시겠습니까?\n모든 포지션 가중치와 선수들의 해당 능력치 점수가 삭제되며 되돌릴 수 없습니다.${weightWarning}`, { tone: 'danger', confirmText: '삭제' }))) return false;
    setIsGlobalLoading(true);
    setLoadingMessage('가중치 항목을 삭제하는 중...');
    try {
      await api.post('/position_point/score_item/delete', { score_cd: item.code });

      applyScoreCodes((codeLists.score_cd || []).filter(c => c.code !== item.code));
      const nextWeights: Record<string, Record<string, number>> = {};
      Object.entries(positionWeights).forEach(([pos, w]) => {
        const { [item.code]: _removed, ...rest } = w;
        nextWeights[pos] = rest;
      });
      setCachedPositionWeights(nextWeights);
      setPositionWeights(nextWeights);
      setMemberScores(prev => prev.filter(s => s.score_cd !== item.code));

      showAlert(`[${item.name}] 항목이 삭제되었습니다.`);
      return true;
    } catch (err: any) {
      console.error(err);
      showAlert(err.response?.data?.detail || '가중치 항목 삭제에 실패했습니다.');
      return false;
    } finally {
      setIsGlobalLoading(false);
    }
  };

  // ─── RENDER ────────────────────────────────────────────────────────────────
  return (
    <div style={{ padding: '0px', backgroundColor: '#f9f9f9', minHeight: '100vh', paddingBottom: editingMemberUid ? '140px' : '70px' }}>
      <SoccerBallLoader visible={isGlobalLoading} message={loadingMessage} />
      {toast}

      {/* Sub Tab Navigation (Toss Segmented Control) */}
      <div style={{
        position: 'sticky', top: 'calc(50px + env(safe-area-inset-top, 0px))', zIndex: 50, backgroundColor: '#fff',
        padding: '12px 20px', borderBottom: '1px solid #f2f4f6',
        boxShadow: '0 2px 8px rgba(0,0,0,0.02)'
      }}>
        <div className="ui-seg" role="tablist">
          {(canAuth ? ['INFO', 'SQUAD', 'SETTINGS'] as const : ['INFO', 'SQUAD'] as const).map(tab => (
            <button className={subTab === tab ? 'on' : ''} key={tab} role="tab" aria-selected={subTab === tab} onClick={() => setSubTab(tab)}>
              {SUB_TAB_LABELS[tab]}
            </button>
          ))}
        </div>
      </div>

      <div style={{ padding: '20px' }}>
        {/* ══ INFO TAB ══════════════════════════════════════════════════════ */}
        {subTab === 'INFO' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
            {/* Team Info Card */}
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                <h3 className="card-title">팀 정보</h3>
                {canTeamEdit && !isEditing && (
                  <button className="ui-btn ui-btn-sm ui-btn-neutral" onClick={handleEditClick}>수정</button>
                )}
                {canTeamEdit && isEditing && (
                  <div className="ui-btn-group">
                    <button className="ui-btn ui-btn-sm ui-btn-neutral" onClick={handleCancelClick}>취소</button>
                    <button className="ui-btn ui-btn-sm ui-btn-primary" onClick={handleSaveClick}>저장</button>
                  </div>
                )}
              </div>

              {teamInfo ? (
                isEditing ? (
                  <div className="ui-field-stack">
                    {[
                      { label: '팀명', key: 'teamname', type: 'text' },
                      { label: '주구장', key: 'location', type: 'text' },
                      { label: '시작시간', key: 'start_time', type: 'text', placeholder: 'HHMM' },
                      { label: '종료시간', key: 'end_time', type: 'text', placeholder: 'HHMM' },
                    ].map(({ label, key, placeholder }) => (
                      <div key={key} className="ui-field-row">
                        <span className="ui-field-label">{label}</span>
                        <input className="ui-input ui-input-sm" type="text" value={(editForm as any)[key] || ''} placeholder={placeholder}
                          onChange={e => setEditForm({ ...editForm, [key]: e.target.value })} style={{ flex: 1 }} />
                      </div>
                    ))}
                    {[
                      { label: '지역', key: 'region_cd', list: 'region_cd' },
                      { label: '활동요일', key: 'day_cd', list: 'day_cd' },
                      { label: '실력', key: 'level_cd', list: 'level_cd' },
                    ].map(({ label, key, list }) => (
                      <div key={key} className="ui-field-row">
                        <span className="ui-field-label">{label}</span>
                        <Select className="ui-select ui-select-sm" value={(editForm as any)[key] || ''} onChange={e => setEditForm({ ...editForm, [key]: e.target.value })} style={{ flex: 1, marginBottom: 0 }}>
                          <option value="">선택</option>
                          {codeLists[list]?.map(c => <option key={c.code} value={c.code}>{c.code_name}{c.reference_1 ? ` (${c.reference_1})` : ''}</option>)}
                        </Select>
                      </div>
                    ))}
                    <div className="ui-field-col">
                      <span className="ui-field-label">코멘트</span>
                      <textarea className="ui-input" rows={3} placeholder="팀 소개 한마디" value={editForm.comment || ''} onChange={e => setEditForm({ ...editForm, comment: e.target.value })} style={{ width: '100%' }} />
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '14px', color: '#555' }}>
                    {[
                      { label: '팀명', value: teamInfo.teamname },
                      { label: '지역', value: getCodeName('region_cd', teamInfo.region_cd) },
                      { label: '활동요일', value: getCodeName('day_cd', teamInfo.day_cd) },
                      { label: '주구장', value: teamInfo.location },
                      { label: '운동 시간', value: `${formatTime(teamInfo.start_time)} ~ ${formatTime(teamInfo.end_time)}` },
                      { label: '실력', value: getCodeName('level_cd', teamInfo.level_cd, true) },
                      { label: '회원 수', value: `${teamInfo.member_count}명` },
                    ].map(({ label, value }) => (
                      <div key={label} style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#888' }}>{label}</span>
                        <span style={{ fontWeight: 'bold', color: '#333' }}>{value}</span>
                      </div>
                    ))}
                    <div style={{ marginTop: '10px', padding: '10px', backgroundColor: '#f4f4f4', borderRadius: '8px', fontSize: '13px', color: '#666' }}>
                      "{teamInfo.comment}"
                    </div>
                  </div>
                )
              ) : (
                <div style={{ textAlign: 'center', color: '#999', padding: '20px 0' }}>팀 정보를 불러오는 중입니다...</div>
              )}
            </div>

            {/* Payment Card */}
            <div ref={paymentCardRef} className="card" style={{ scrollMarginTop: '70px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                <h3 className="card-title">입금 안내</h3>
                {!isPaymentEditing && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {payments.length > 0 && (
                      <button className="ui-btn ui-btn-icon ui-btn-kakao" onClick={handleKakaoSharePayment} title="카카오톡으로 입금 안내 공유" aria-label="카카오톡으로 입금 안내 공유">
                        <Icon name="chat-circle-dots" weight="fill" size={18} />
                      </button>
                    )}
                    {payments.length > 0 && (
                      <button className="ui-btn ui-btn-icon ui-btn-neutral" onClick={handleCopyPaymentText} title="카톡 공유용 입금 안내 복사" aria-label="카톡 공유용 입금 안내 복사">
                        <Icon name="copy" size={18} />
                      </button>
                    )}
                    {canPaymentEdit && (
                      <button className="ui-btn ui-btn-sm ui-btn-neutral" onClick={handlePaymentEditClick}>수정</button>
                    )}
                  </div>
                )}
                {canPaymentEdit && isPaymentEditing && (
                  <div className="ui-btn-group">
                    <button className="ui-btn ui-btn-sm ui-btn-neutral" onClick={handlePaymentCancelClick}>취소</button>
                    <button className="ui-btn ui-btn-sm ui-btn-primary" onClick={handlePaymentSaveClick}>저장</button>
                  </div>
                )}
              </div>

              {!isPaymentEditing ? (
                payments.length > 0 ? (
                  payments.map(payment => {
                    const account = teamAccounts.find(a => a.team_account_seq === payment.team_account_seq);
                    const bankName = getCodeName('bank_cd', account?.bank_cd) || '알 수 없음';
                    const paymentName = getCodeName('payment_cd', payment.payment_cd) || (payment.payment_cd === '01' ? '월회비' : '지각비');
                    const isMonthly = payment.payment_cd === '01';
                    const primaryColor = isMonthly ? 'var(--color-primary)' : '#f04452';
                    return (
                      <div key={payment.payment_cd} style={{ marginBottom: '20px' }}>
                        <div style={{ fontWeight: 'bold', color: primaryColor, marginBottom: '5px' }}>{paymentName} 안내</div>
                        <div style={{ fontSize: '14px', color: '#555', marginBottom: '8px' }}>
                          {Number(payment.amount).toLocaleString()}원
                          {isMonthly && <><br />(상/하반기 일시납 각 6만원)</>}
                        </div>
                        {account && (
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#f4f4f4', padding: '10px 15px', borderRadius: '8px' }}>
                            <div style={{ fontSize: '14px', color: '#333' }}>
                              <strong>{bankName}</strong> {account.account_enc}<br />
                              <span style={{ fontSize: '12px', color: '#888' }}>예금주: {getAccountHolder(payment.payment_cd)}</span>
                            </div>
                            <button className="ui-btn ui-btn-sm ui-btn-secondary" style={{ flexShrink: 0 }} onClick={() => copyToClipboard(account.account_enc)}>
                              복사
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div style={{ fontSize: '14px', color: '#999', textAlign: 'center', padding: '20px 0' }}>등록된 입금 안내가 없습니다.</div>
                )
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                  {editPayments.map((payment, idx) => {
                    const account = editAccounts.find(a => a.team_account_seq === payment.team_account_seq);
                    return (
                      <div key={idx} className="ui-field-group">
                        <div className="ui-field-row">
                          <span className="ui-field-label">종류</span>
                          <Select className="ui-select ui-select-sm" value={payment.payment_cd} onChange={e => updateEditPayment(idx, 'payment_cd', e.target.value)} style={{ flex: 1 }}>
                            {codeLists.payment_cd?.map(c => <option key={c.code} value={c.code}>{c.code_name}</option>)}
                          </Select>
                        </div>
                        <div className="ui-field-row">
                          <span className="ui-field-label">금액</span>
                          <input className="ui-input ui-input-sm is-number" inputMode="numeric" placeholder="0" type="number" value={Number(payment.amount).toString()} onChange={e => updateEditPayment(idx, 'amount', Number(e.target.value))} style={{ flex: 1 }} />
                        </div>
                        {account && (
                          <>
                            <div className="ui-field-row">
                          <span className="ui-field-label">은행</span>
                              <Select className="ui-select ui-select-sm" value={account.bank_cd} onChange={e => updateEditAccount(account.team_account_seq, 'bank_cd', e.target.value)} style={{ flex: 1 }}>
                                {codeLists.bank_cd?.map(c => <option key={c.code} value={c.code}>{c.code_name}</option>)}
                              </Select>
                            </div>
                            <div className="ui-field-row">
                          <span className="ui-field-label">계좌</span>
                              <input className="ui-input ui-input-sm is-number" inputMode="numeric" placeholder="계좌번호" type="text" value={account.account_enc} onChange={e => updateEditAccount(account.team_account_seq, 'account_enc', e.target.value)} style={{ flex: 1 }} />
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Position Weight Section (Admin only) */}
            {canWeight && (
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h3 className="card-title">포지션 가중치 관리</h3>
                    <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: '#8b95a1' }}>
                      포지션별 스탯 가중치를 설정합니다. (각 포지션별 총합: 1.0)
                    </p>
                  </div>
                  <button className={`ui-btn ui-btn-sm ${showWeightEditor ? 'ui-btn-secondary' : 'ui-btn-neutral'}`} onClick={() => setShowWeightEditor(!showWeightEditor)}>
                    {showWeightEditor ? '가중치 닫기 ▴' : '가중치 수정 ▾'}
                  </button>
                </div>
                {showWeightEditor && (
                  <WeightEditor
                    weights={positionWeights}
                    scoreItems={scoreItems}
                    onSave={handleSaveWeights}
                    onAddItem={handleAddScoreItem}
                    onDeleteItem={handleDeleteScoreItem}
                    onClose={() => setShowWeightEditor(false)}
                    isSaving={isSavingWeights}
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* ══ SQUAD TAB ═════════════════════════════════════════════════════ */}
        {subTab === 'SQUAD' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
            {/* 가입 승인 대기 (선수 관리 권한, 대기자가 있을 때만 표시) */}
            {canMember && (
              <PendingMembersCard teamUid={TEAM_UID} members={teamMembers} onApproved={reloadSquad} showToast={showToast} />
            )}

            <div className="card squad-card">

              {/* Squad Header */}
              <div className="squad-header">
                <div className="squad-header-title">
                  <h3 className="card-title">선수단 명단</h3>
                  <p className="card-desc">
                    좌우로 넘겨 선수 카드를 볼 수 있습니다.{(canMember || canScoreEdit) ? ' 펼치기를 누르면 능력치를 확인하고 수정할 수 있습니다.' : ''}
                  </p>
                </div>
                <div className="squad-header-actions">
                  <button
                    type="button"
                    className={`ui-btn ui-btn-icon ${squadSearchOpen ? 'ui-btn-secondary' : 'ui-btn-neutral'}`}
                    onClick={() => (squadSearchOpen ? closeSquadSearch() : setSquadSearchOpen(true))}
                    aria-label={squadSearchOpen ? '검색 닫기' : '선수 이름 검색'}
                    aria-expanded={squadSearchOpen}
                  >
                    <Icon name="magnifying-glass" size={18} />
                  </button>
                  <span className="ui-label">
                    {squadQuery.trim() ? `${squadList.length} / ` : ''}총 {teamMembers.length}명
                  </span>
                  {canMember && (
                    <button className="ui-btn ui-btn-sm ui-btn-secondary" onClick={() => setShowAddMember(true)}>
                      + 선수 추가
                    </button>
                  )}
                </div>
              </div>

              {/* Add Member Form */}
              {showAddMember && (
                <div style={{ marginBottom: '16px', padding: '16px', backgroundColor: 'var(--color-primary-tint)', borderRadius: '12px', border: '1px solid var(--color-primary-border)' }}>
                  <div style={{ fontSize: 'calc(var(--fs-14) * var(--scale-factor, 1))', fontWeight: 700, color: 'var(--gray-900)', marginBottom: '10px' }}>신규 선수 등록</div>
                  <input className="ui-input"
                    type="text"
                    placeholder="선수 이름을 입력하세요"
                    value={newMemberName}
                    onChange={e => setNewMemberName(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') handleAddMember(); }} style={{ width: '100%' }} />
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button className="ui-btn ui-btn-md ui-btn-neutral" style={{ flex: 1 }} onClick={() => { setShowAddMember(false); setNewMemberName(''); }}>
                      취소
                    </button>
                    <button className="ui-btn ui-btn-md ui-btn-primary" style={{ flex: 2 }} onClick={handleAddMember} disabled={isAddingMember || !newMemberName.trim()}>
                      {isAddingMember ? '추가 중...' : '등록하기 (기본 13점)'}
                    </button>
                  </div>
                </div>
              )}

              {/* 이름 검색: 이름에 글자가 들어가면 보임 (대소문자 무시) */}
              {squadSearchOpen && (
              <div className="squad-search">
                <Icon name="magnifying-glass" size={20} className="squad-search-icon" />
                <input
                  className="ui-input squad-search-input"
                  type="search"
                  inputMode="search"
                  enterKeyHint="search"
                  placeholder="선수 이름 검색"
                  aria-label="선수 이름 검색"
                  value={squadQuery}
                  autoFocus
                  onChange={e => setSquadQuery(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Escape') closeSquadSearch(); }}
                />
                <button type="button" className="ui-btn ui-btn-icon ui-btn-neutral squad-search-clear" onClick={closeSquadSearch} aria-label="검색 닫기">
                  <Icon name="x" size={16} />
                </button>
              </div>
              )}

              {/* Member List: 신분증 모양 카드 슬라이더 (본인 카드가 맨 앞) */}
              <MemberIdSlider
                key={squadQuery.trim()}
                members={squadList}
                emptyText={`'${squadQuery.trim()}' 이름의 선수가 없어요.`}
                onCurrentChange={uid => {
                  // 펼친 채로 넘기면 펼친 능력치도 지금 카드 선수로 (점수 수정 중이면 그대로 둠)
                  if (!editingMemberUid) setExpandedMemberUid(prev => (prev && prev !== uid ? uid : prev));
                }}
                renderCard={member => {
                  const memberScoreList = memberScores.filter(s => s.member_uid === member.member_uid);
                  // 점수가 가장 높은 포지션 2개
                  const positions = calculatePositionScores(memberScoreList, positionWeights)
                    .sort((a, b) => b.score - a.score)
                    .slice(0, 2);
                  const statusCd = member.status_cd || '01';
                  const mbti = mbtiByMember[member.member_uid];
                  const photo = photoVersions[member.member_uid];
                  const phone = member.user_id ? phoneByUser[member.user_id] : undefined;
                  const isExpanded = expandedMemberUid === member.member_uid;
                  return (
                    <div className={`id-card${isExpanded ? ' expanded' : ''}`}>
                      <div className="id-card-band">
                        <img src={teamLogoImg} alt="" />
                        <span>풋고추FC</span>
                        <em>{member.member_uid === myMemberUid ? 'MY CARD' : 'PLAYER'}</em>
                      </div>
                      <div className="id-card-body">
                        <div className="id-card-main">
                          {/* 왼쪽: 프로필 / 이름 */}
                          <div className="id-card-profile">
                            <div className="id-card-photo">
                              {photo ? <img src={profileImageUrl(TEAM_UID, member.member_uid, photo)} alt="" loading="lazy" /> : <span><Emoji char="👤" /></span>}
                            </div>
                            <div className="id-card-name">{member.member_name}</div>
                          </div>
                          {/* 오른쪽: 능력치 6각형 그래프 (수치는 능력치 보기 권한자만) */}
                          <div className="id-card-radar">
                            <RadarChart scores={calculateRadarScores(memberScoreList)} size={200} showValues={canScoreView} />
                          </div>
                        </div>
                        <dl className="id-card-info">
                          <div>
                            <dt>주 포지션</dt>
                            <dd className="id-card-positions">
                              {/* 점수는 능력치 보기 권한자만 */}
                              {positions.map((pos, i) => (
                                <span key={pos.code} style={{ backgroundColor: pos.bgColor }}>
                                  {i === 0 && '★ '}{pos.name}{canScoreView && ` ${pos.score.toFixed(1)}`}
                                </span>
                              ))}
                            </dd>
                          </div>
                          <div>
                            <dt>풋살 MBTI</dt>
                            <dd>{mbti ? <><b>{mbti}</b> {TYPES[mbti]?.name}</> : <span className="muted">미등록</span>}</dd>
                          </div>
                          <div>
                            <dt>전화번호</dt>
                            <dd>{phone ? <a href={`tel:${phone.replace(/\D/g, '')}`}>{formatPhone(phone)}</a> : <span className="muted">-</span>}</dd>
                          </div>
                          <div>
                            <dt>상태</dt>
                            <dd>
                              {/* 일반: 라벨만 / 관리자: 같은 모양의 라벨을 누르면 상태를 고를 수 있음 */}
                              {canMember && statusPickerUid === member.member_uid ? (
                                <span className="id-card-status-pick" role="radiogroup" aria-label={`${member.member_name} 상태`}>
                                  {codeLists.status_cd?.map(c => (
                                    <button
                                      key={c.code}
                                      role="radio"
                                      aria-checked={statusCd === c.code}
                                      className={`id-card-status-label status-${c.code}${statusCd === c.code ? ' current' : ''}`}
                                      onClick={() => {
                                        setStatusPickerUid(null);
                                        if (c.code !== statusCd) updateMemberStatus(member.member_uid, c.code);
                                      }}
                                    >
                                      {c.code_name}
                                    </button>
                                  ))}
                                </span>
                              ) : canMember ? (
                                <button
                                  className={`id-card-status-label status-${statusCd} editable`}
                                  onClick={() => setStatusPickerUid(member.member_uid)}
                                  title="눌러서 상태 변경"
                                >
                                  {getCodeName('status_cd', statusCd) || '-'} ▾
                                </button>
                              ) : (
                                <span className={`id-card-status-label status-${statusCd}`}>{getCodeName('status_cd', statusCd) || '-'}</span>
                              )}
                            </dd>
                          </div>
                        </dl>
                      </div>
                      {(canMember || canScoreEdit) && (
                        <div className="id-card-actions">
                          {canMember && (
                            <button className="danger" onClick={() => handleDeleteMember(member)}>탈퇴</button>
                          )}
                          <button className={isExpanded ? 'on' : ''} onClick={() => toggleExpanded(member.member_uid)}>
                            {isExpanded ? '접기 ▴' : '펼치기 ▾'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                }}
              />

              {/* 펼친 선수의 능력치 (관리자) */}
              {(() => {
                const member = teamMembers.find(m => m.member_uid === expandedMemberUid);
                if (!member) return null;
                const isEditingThisMember = editingMemberUid === member.member_uid;
                const memberScoreList = memberScores.filter(s => s.member_uid === member.member_uid);
                const avgScore = (() => {
                  if (memberScoreList.length === 0) return '13.0';
                  const sum = memberScoreList.reduce((acc, curr) => acc + (parseFloat(curr.score_val) || 0), 0);
                  return (sum / memberScoreList.length).toFixed(1);
                })();
                const radarScores = calculateRadarScores(memberScoreList);
                return (
                  <div className="id-card-detail">
                    <div className="id-card-detail-title">
                      <b>{member.member_name}</b> 능력치
                      <button onClick={() => toggleExpanded(member.member_uid)} aria-label="접기"><Icon name="x" size={20} /></button>
                    </div>
                        <div className="member-expanded" style={{ backgroundColor: '#ffffff', borderTop: '1px solid #f2f4f6' }}>
                          {/* 6각형 그래프 영역 (모든 사용자에게 노출) */}
                          <div className="radar-box" style={{ marginBottom: '18px', padding: '14px', backgroundColor: '#f9fafb', borderRadius: '12px', border: '1px solid #f2f4f6', textAlign: 'center' }}>
                            <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#4e5968', marginBottom: '8px' }}>
                              <Icon name="chart-polar" size={16} /> 능력치 6각형 레이더
                            </div>
                            <RadarChart scores={radarScores} size={220} showValues={canScoreView} />
                          </div>

                          {/* Stats header bar */}
                          <div className="report-header" style={{ marginBottom: '14px', paddingBottom: '12px', borderBottom: '1px solid #f2f4f6' }}>
                            <div className="report-header-title">
                              <span style={{ fontSize: '14px', fontWeight: 'bold', color: '#191f28' }}>능력치 리포트</span>
                              {canScoreView ? (
                                <span style={{ fontSize: '12px', color: 'var(--toss-blue)', fontWeight: 'bold', backgroundColor: 'var(--toss-light-blue)', padding: '2px 8px', borderRadius: '8px' }}>
                                  <Emoji char="⭐" /> 평균 {avgScore}점
                                </span>
                              ) : (
                                <span style={{ fontSize: '11px', color: '#8b95a1', backgroundColor: '#f2f4f6', padding: '2px 8px', borderRadius: '8px' }}>
                                  <Icon name="lock-simple" size={16} /> 상세 수치 비공개
                                </span>
                              )}
                            </div>
                            {canScoreEdit && (
                              <div className="report-header-action">
                                {!isEditingThisMember ? (
                                  <button className="ui-btn ui-btn-sm ui-btn-secondary" onClick={e => { e.stopPropagation(); handleStartEditScores(member.member_uid); }}>
                                    <Icon name="pencil-simple" size={16} /> 수정하기
                                  </button>
                                ) : (
                                  <span style={{ fontSize: '12px', color: 'var(--toss-blue)', fontWeight: 'bold' }}><Emoji char="✍️" /> 편집 중 (0~20점)</span>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Grouped Stats Categories */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            {reportCategories.map(category => {
                              const catScores = category.codes.map(code => {
                                const found = memberScoreList.find(s => s.score_cd === code);
                                return isEditingThisMember ? (editingScores[code] ?? 13) : (found ? parseInt(found.score_val, 10) : 13);
                              });
                              const catAvg = (catScores.reduce((a, b) => a + b, 0) / catScores.length).toFixed(1);

                              return (
                                <div key={category.id} style={{ backgroundColor: '#f9fafb', borderRadius: '12px', padding: '12px 14px', border: '1px solid #f2f4f6' }}>
                                  <div className="report-category-header" style={{ marginBottom: '10px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                      <Emoji char={category.icon} />
                                      <span style={{ fontSize: '13px', fontWeight: 'bold', color: '#333d4b' }}>{category.title}</span>
                                    </div>
                                    {canScoreView && (
                                      <span style={{ fontSize: '11px', fontWeight: 'bold', color: category.color, backgroundColor: category.bgColor, padding: '2px 8px', borderRadius: '10px' }}>
                                        평균 {catAvg}
                                      </span>
                                    )}
                                  </div>

                                  <div className="report-grid">
                                    {category.codes.map(code => {
                                      const codeObj = codeLists.score_cd?.find(c => c.code === code);
                                      const codeName = codeObj?.code_name || STAT_NAMES[code] || code;
                                      const existing = memberScoreList.find(s => s.score_cd === code);
                                      const scoreVal = isEditingThisMember ? (editingScores[code] ?? 13) : (existing ? parseInt(existing.score_val, 10) : 13);

                                      return (
                                        <div key={code} className="report-item" style={{
                                          backgroundColor: '#fff', padding: '8px 10px', borderRadius: '8px',
                                          border: isEditingThisMember ? '1px solid #d0d7de' : '1px solid #f2f4f6',
                                          boxShadow: '0 1px 2px rgba(0,0,0,0.02)'
                                        }}>
                                          <span className="report-item-name" style={{ fontSize: '12px', color: '#4e5968', fontWeight: 500 }}>{codeName}</span>

                                          {/* 권한이 관리자인 경우만 수치 노출, 일반 사용자는 잠금 표시 */}
                                          {canScoreView ? (
                                            isEditingThisMember ? (
                                              <input className="ui-input ui-input-sm is-number is-compact" inputMode="numeric" type="number" min="0" max="20"
                                                value={editingScores[code] ?? 13}
                                                onChange={e => handleScoreFieldChange(code, e.target.value)} style={{ width: '56px' }} />
                                            ) : (
                                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                <div style={{ width: '32px', height: '4px', backgroundColor: '#eef0f2', borderRadius: '2px', overflow: 'hidden' }}>
                                                  <div style={{
                                                    width: `${Math.min(100, (scoreVal / 20) * 100)}%`, height: '100%',
                                                    backgroundColor: scoreVal >= 15 ? 'var(--toss-blue)' : scoreVal >= 10 ? 'var(--toss-green)' : 'var(--toss-orange)',
                                                    borderRadius: '2px'
                                                  }} />
                                                </div>
                                                <span style={{
                                                  fontSize: '13px', fontWeight: 'bold', minWidth: '18px', textAlign: 'right',
                                                  color: scoreVal >= 15 ? 'var(--toss-blue)' : scoreVal >= 10 ? '#191f28' : '#8b95a1'
                                                }}>{scoreVal}</span>
                                              </div>
                                            )
                                          ) : (
                                            <span style={{ fontSize: '12px', color: '#c5cdd7', fontWeight: 'bold' }}><Icon name="lock-simple" size={16} /></span>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                  </div>
                );
              })()}
            </div>

            {/* Terminated Members (관리자 전용) */}
            {canTerminated && (
              <div className="card squad-card">
                <div className="squad-header">
                  <div className="squad-header-title">
                    <h3 className="card-title">탈퇴자 목록</h3>
                    <p className="card-desc">
                      관리자만 볼 수 있습니다. 복구하거나 완전 삭제할 수 있습니다.
                    </p>
                  </div>
                  <div className="squad-header-actions">
                    <span style={{ backgroundColor: '#f2f4f6', padding: '6px 12px', borderRadius: '14px', fontSize: '13px', fontWeight: 'bold', color: '#4e5968' }}>
                      총 {terminatedMembers.length}명
                    </span>
                  </div>
                </div>

                {terminatedMembers.length === 0 ? (
                  <div style={{ padding: '20px', textAlign: 'center', fontSize: '13px', color: '#8b95a1', backgroundColor: '#f9fafb', borderRadius: '12px' }}>
                    탈퇴한 선수가 없습니다.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {terminatedMembers.map(member => (
                      <div key={member.member_uid} className="terminated-row" style={{
                        padding: '12px 16px', border: '1px solid #f2f4f6', borderRadius: '14px', backgroundColor: '#f9fafb'
                      }}>
                        <div className="member-card-info">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span className="member-card-name" style={{ fontWeight: 'bold', fontSize: '15px', color: '#4e5968' }}>{member.member_name}</span>
                            {member.user_id && (
                              <span style={{ backgroundColor: '#FEE500', color: '#000', padding: '2px 6px', borderRadius: '4px', fontSize: '10px', fontWeight: 'bold' }}>K</span>
                            )}
                          </div>
                          <div style={{ fontSize: '12px', color: '#8b95a1', marginTop: '2px' }}>
                            탈퇴일 {formatDt(member.terminate_dt)}
                          </div>
                        </div>
                        <div className="member-card-actions">
                          <button className="ui-btn ui-btn-sm ui-btn-secondary" onClick={() => handleRestoreMember(member)}>
                            복구
                          </button>
                          <button className="ui-btn ui-btn-sm ui-btn-danger-soft" onClick={() => handlePurgeMember(member)}>
                            완전 삭제
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {subTab === 'SETTINGS' && canAuth && (
        <div style={{ padding: '0 20px 20px' }}>
          <SettingsTab />
        </div>
      )}

      {/* Sticky Save Bar */}
      {editingMemberUid && (
        <div style={{
          position: 'fixed', bottom: 'calc(var(--tabbar-h) + var(--dock-h))', left: '50%', transform: 'translateX(-50%)',
          width: '100%', maxWidth: '1200px', backgroundColor: 'rgba(255,255,255,0.96)',
          backdropFilter: 'blur(10px)', boxShadow: '0 -4px 20px rgba(0,0,0,0.08)',
          borderTop: '1px solid #f2f4f6', padding: '12px 20px',
          display: 'flex', gap: '12px', zIndex: 1050, boxSizing: 'border-box'
        }}>
          <button className="ui-btn ui-btn-md ui-btn-neutral" style={{ flex: 1 }} onClick={handleCancelEditScores} disabled={isSavingScores}>
            취소
          </button>
          <button className="ui-btn ui-btn-md ui-btn-primary" style={{ flex: 2 }} onClick={handleSaveScores} disabled={isSavingScores}>
            {isSavingScores ? '저장 중...' : '저장하기'}
          </button>
        </div>
      )}
    </div>
  );
}
