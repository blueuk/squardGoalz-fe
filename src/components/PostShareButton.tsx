import Icon from './Icon';
import { copyText } from './clipboard';
import { shareKakaoText } from './kakaoShare';
import { deepLinkPath } from '../deepLink';
import { useToast } from './Toast';
import { CATEGORY_LABEL, fullDate, type PostDetailData } from './postTypes';

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

// 단톡방에 남는 문구라 본문은 넣지 않고 제목과 투표 질문만 보냄 (제목·질문이 길어도 카카오 제한 200자 안)
const buildText = (post: PostDetailData) => [
  `${post.category_cd === 'notice' ? '📢' : '💬'} [${CATEGORY_LABEL[post.category_cd]}] ${cut(post.title, 90)}`,
  post.poll && `\n🗳️ ${cut(post.poll.question, 50)}`,
  post.poll && (post.poll.closed ? '투표 결과를 확인해보세요' : `${fullDate(post.poll.end_dt).slice(0, 16)}까지 투표`),
].filter(Boolean).join('\n');

// 게시글 카카오톡 공유: 메시지 버튼을 누르면 앱에서 이 글이 바로 열림
export default function PostShareButton({ post }: { post: PostDetailData }) {
  const { toast, showToast } = useToast();

  const share = async () => {
    const text = buildText(post);
    const path = deepLinkPath(`post-${post.post_seq}`);
    try {
      await shareKakaoText(text, post.poll && !post.poll.closed ? '투표하러 가기' : '글 보기', path);
    } catch (err) {
      console.error('카카오톡 공유 실패', err);
      const ok = await copyText(`${text}\n${window.location.origin}${path}`);
      showToast(ok ? '카톡 공유를 열 수 없어 복사했어요. 카톡에 붙여넣어 주세요' : '공유에 실패했습니다');
    }
  };

  return (
    <>
      {toast}
      <button type="button" className="ui-btn ui-btn-text" onClick={share} aria-label="카카오톡으로 이 글 공유">
        <Icon name="share-network" size={16} />공유
      </button>
    </>
  );
}
