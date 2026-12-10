// 로컬 미리보기 전용 api (vite.preview.config.ts 에서 src/api.ts 대신 사용, 운영 빌드에는 포함되지 않음)
// - 로그인: 가짜 세션 (?role=admin 관리자 / ?role=user 일반). 카카오 로그인은 운영 주소로만 돌아오므로 로컬에서 쓸 수 없음
// - 선수·일정·투표·배정·능력치·입금: 가상의 팀 (previewTeam.ts). 운영 서버는 승인된 팀원에게만 보여줌
// - 공통코드·유튜브 목록: 운영 서버에서 읽음. 그 밖에 로그인이 필요한 조회는 빈 결과로 대신함
// - 저장·삭제(POST): 서버로 보내지 않음 (운영 데이터가 바뀌지 않도록)
// - 소식 탭 게시판: 브라우저 안의 가짜 게시판 (previewPosts.ts). 새로고침하면 처음으로 돌아감
import axios from 'axios';
import { createPreviewPosts } from './previewPosts';
import { createPreviewTeam } from './previewTeam';

const real = axios.create({ withCredentials: true });

const role = new URLSearchParams(window.location.search).get('role') === 'user' ? 'user' : 'admin';

const ALL_PERMISSIONS = [
  'arrange.manage', 'schedule.manage', 'vote.manage', 'schedule.past', 'team.edit', 'payment.edit',
  'weight.manage', 'member.manage', 'member.terminated', 'score.view', 'score.edit', 'auth.manage', 'post.manage',
];
const USER_PERMISSIONS = ['schedule.manage', 'vote.manage']; // 일반 역할 기본 권한

const previewUserid = `preview-${role}`;
const team = createPreviewTeam(previewUserid, role === 'admin');
const posts = createPreviewPosts(async () => team.me.member_name, role === 'admin');

const ok = (data: unknown) => ({ data, status: 200, statusText: 'OK', headers: {}, config: {} });

const api = {
  async get(url: string, config?: { params?: Record<string, unknown> }) {
    const path = url.split('?')[0];
    if (path.startsWith('/team_post/')) return ok(await posts.get(path, config?.params));
    if (path === '/kakao/session') {
      return ok({ userid: previewUserid, nickname: role === 'admin' ? '미리보기 관리자' : '미리보기 일반' });
    }
    if (path === '/permission/me') {
      return ok({ userid: previewUserid, auth_cd: role === 'admin' ? '01' : '02', permissions: role === 'admin' ? ALL_PERMISSIONS : USER_PERMISSIONS, approved: true });
    }
    const sample = team.get(url, config?.params);
    if (sample !== undefined) return ok(sample);
    try {
      return await real.get(url, config);
    } catch (err: any) {
      if (err.response?.status === 401 || err.response?.status === 403) {
        console.info(`[미리보기] 로그인이 필요한 조회라 빈 결과로 대신함: ${url}`);
        return ok([]);
      }
      throw err;
    }
  },
  async post(url: string, body?: unknown) {
    if (url.startsWith('/team_post/')) return ok(await posts.post(url, body as Record<string, unknown>));
    console.info('[미리보기] 저장하지 않음:', url, body);
    return ok({ message: '(미리보기) 저장하지 않음', version: String(Date.now()), linked: true });
  },
};

export default api;
