// 로컬 미리보기용 가짜 게시판: 브라우저 메모리에만 있고 새로고침하면 처음으로 돌아감 (서버로 보내지 않음)
// 규칙은 백엔드 teamPost/teamPostService.py 와 같게 맞춤
type Row = Record<string, any>;
const now = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 19);
const fail = (status: number, detail: string) => Object.assign(new Error(detail), { response: { status, data: { detail } } });

export function createPreviewPosts(me: () => Promise<string>, manager: boolean) {
  let seq = 100;
  const posts: Row[] = [
    { post_seq: 1, category_cd: 'free', title: '토요일 경기 끝나고 식사 같이 하실 분', content: '경기장 근처 국밥집 예약하려고 합니다.\n덧글로 알려주세요!', pinned: false, writer: '예시회원', create_dt: '2026-12-06T21:14:08', update_dt: null, views: 12, likes: 3, liked: false, deleted: false },
    { post_seq: 2, category_cd: 'notice', title: '12월 경기 일정과 회비 안내', content: '12월 회비는 첫째 주까지 입금해주세요.\n\n경기 영상은 채널에서 볼 수 있습니다.\nhttps://www.youtube.com/@FC_GreeN_PeppeR', pinned: true, writer: '예시관리자', create_dt: '2026-12-01T09:30:27', update_dt: '2026-12-02T10:05:41', views: 24, likes: 8, liked: true, deleted: false },
  ];
  const comments: Row[] = [
    { comment_seq: 1, post_seq: 1, content: '저 갑니다', writer: '예시회원2', create_dt: '2026-12-06T21:20:33', update_dt: null, likes: 1, liked: false },
  ];
  const logs: Row[] = [];
  const viewed = new Set<number>();

  const log = (action_cd: string, p: Row, worker: string) => logs.unshift({
    log_seq: ++seq, post_seq: p.post_seq, action_cd, category_cd: p.category_cd, title: p.title, content: p.content, worker_name: worker, create_dt: now(),
  });
  const find = (id: number) => {
    const p = posts.find(x => x.post_seq === id && !x.deleted);
    if (!p) throw fail(404, '삭제되었거나 없는 게시글입니다.');
    return p;
  };
  const summary = (p: Row) => ({
    post_seq: p.post_seq, category_cd: p.category_cd, title: p.title, pinned: p.pinned, writer_name: p.writer, create_dt: p.create_dt, update_dt: p.update_dt,
    view_count: p.views, like_count: p.likes, comment_count: comments.filter(c => c.post_seq === p.post_seq).length,
  });

  return {
    async get(path: string, params: Row = {}): Promise<unknown> {
      const name = await me();
      if (path === '/team_post/list') {
        const rows = posts.filter(p => !p.deleted && (!params.category_cd || p.category_cd === params.category_cd))
          .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.post_seq - a.post_seq);
        const from = params.offset ?? 0;
        return { total: rows.length, items: rows.slice(from, from + (params.limit ?? 10)).map(summary) };
      }
      if (path === '/team_post/detail') {
        const p = find(params.post_seq);
        const own = p.writer === name;
        return {
          ...summary(p), content: p.content, liked: p.liked, can_edit: own, can_delete: own || manager, can_pin: manager,
          comments: comments.filter(c => c.post_seq === p.post_seq).map(c => ({
            comment_seq: c.comment_seq, content: c.content, writer_name: c.writer, create_dt: c.create_dt, update_dt: c.update_dt,
            like_count: c.likes, liked: c.liked, can_edit: c.writer === name, can_delete: c.writer === name || manager,
          })),
        };
      }
      return [...logs];
    },

    async post(path: string, body: Row): Promise<unknown> {
      const name = await me();
      if (path === '/team_post/view') {
        const p = find(body.post_seq);
        if (!viewed.has(p.post_seq)) { viewed.add(p.post_seq); p.views++; }
        return { view_count: p.views };
      }
      if (path === '/team_post/save') {
        if (body.category_cd === 'notice' && !manager) throw fail(403, '공지사항은 관리자만 쓸 수 있습니다.');
        const next = { category_cd: body.category_cd, title: body.title.trim(), content: body.content.trim() };
        if (body.post_seq) {
          const p = find(body.post_seq);
          log('update', p, name);
          Object.assign(p, next, { update_dt: now() });
          return { post_seq: p.post_seq };
        }
        const p: Row = { ...next, post_seq: ++seq, pinned: false, writer: name, create_dt: now(), update_dt: null, views: 0, likes: 0, liked: false, deleted: false };
        posts.push(p);
        log('create', p, name);
        return { post_seq: p.post_seq };
      }
      if (path === '/team_post/delete') { const p = find(body.post_seq); log('delete', p, name); p.deleted = true; }
      if (path === '/team_post/pin') { const p = find(body.post_seq); p.pinned = body.pin; log(body.pin ? 'pin' : 'unpin', p, name); }
      if (path === '/team_post/like') {
        const t = body.target_cd === 'post' ? find(body.target_seq) : comments.find(c => c.comment_seq === body.target_seq)!;
        if (t.liked !== body.like) { t.liked = body.like; t.likes += body.like ? 1 : -1; }
        return { liked: t.liked, like_count: t.likes };
      }
      if (path === '/team_post/comment/save') {
        const c = comments.find(x => x.comment_seq === body.comment_seq);
        if (c) Object.assign(c, { content: body.content.trim(), update_dt: now() });
        else comments.push({ comment_seq: ++seq, post_seq: body.post_seq, content: body.content.trim(), writer: name, create_dt: now(), update_dt: null, likes: 0, liked: false });
      }
      if (path === '/team_post/comment/delete') comments.splice(comments.findIndex(c => c.comment_seq === body.comment_seq), 1);
      return { message: '(미리보기) 완료' };
    },
  };
}
