import api from '../api';
import { loadImage, toBlob } from './profileImage';

// 게시글 사진: 원본을 보내지 않고 브라우저에서 줄임 (서버 저장 용량 최소화, 사진 속 위치 정보도 함께 빠짐)
const MAX_SIDE = 1280;
const MAX_BYTES = 500 * 1024; // 서버 제한과 같음
export const MAX_IMAGES = 10;

// 용량이 넘으면 화질, 그다음 크기를 낮춰 다시 시도
const STEPS = [{ side: MAX_SIDE, quality: 0.8 }, { side: MAX_SIDE, quality: 0.6 }, { side: 960, quality: 0.6 }, { side: 720, quality: 0.5 }];

async function resize(file: File): Promise<Blob> {
  const img = await loadImage(file);
  for (const { side, quality } of STEPS) {
    const ratio = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('사진을 처리하지 못했습니다.');
    ctx.fillStyle = '#fff'; // JPEG 로 저장될 때 투명한 부분이 검게 되지 않도록
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const webp = await toBlob(canvas, 'image/webp', quality);
    const blob = webp?.type === 'image/webp' ? webp : await toBlob(canvas, 'image/jpeg', quality);
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error('사진을 충분히 줄이지 못했습니다. 다른 사진을 골라주세요.');
}

// 올리고 사진 번호를 돌려받음
export async function uploadPostImage(teamUid: string, file: File): Promise<number> {
  const blob = await resize(file);
  const form = new FormData();
  form.append('team_uid', teamUid);
  form.append('file', blob, blob.type === 'image/webp' ? 'photo.webp' : 'photo.jpg');
  const res = await api.post('/team_post/image', form);
  return res.data.image_seq;
}
