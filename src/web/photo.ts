// 오피스 배경 사진: 설정 값 검증, 줄일 크기, 맞추기 계산, 덮개 색(순수 함수).
// 사진은 브라우저 안에서 줄이고 다시 인코딩해 localStorage에만 둔다. 서버로 보내지 않는다.
// 이미지·캔버스를 다루는 부분은 dom/photo-backdrop.ts(그리기)와 dom/photo-settings.ts(고르기)에 있다.
import type { ThemeId } from './theme.js';

export const PHOTO_KEY = 'desk-of-agents.photo';
export const PHOTO_SETTINGS_KEY = 'desk-of-agents.photo-settings';

/** 저장할 사진의 긴 변 최대 픽셀 */
export const PHOTO_MAX_EDGE = 1440;
/**
 * 저장할 data URL의 최대 글자 수. localStorage는 출처마다 약 5MB(브라우저마다 다름)라
 * 다른 설정과 함께 여유 있게 들어가도록 잡는다
 */
export const PHOTO_MAX_CHARS = 1_500_000;
/** 상한을 넘으면 차례로 낮춰 본다(긴 변, 품질) */
export const ENCODE_STEPS: readonly { edge: number; quality: number }[] = [
  { edge: 1440, quality: 0.85 },
  { edge: 1440, quality: 0.7 },
  { edge: 1080, quality: 0.7 },
  { edge: 720, quality: 0.6 },
];

export const PHOTO_FITS = ['cover', 'contain'] as const;
export type PhotoFit = (typeof PHOTO_FITS)[number];

export interface PhotoSettings {
  fit: PhotoFit;
  /** 흐림(캔버스 픽셀) 0~12 */
  blur: number;
  /** 덮개 농도(%) 0~80. 주간은 밝게, 야간은 어둡게 덮는다 */
  veil: number;
  /** 픽셀 느낌: 사무실 논리 해상도로 줄였다가 보간 없이 키운다 */
  pixelate: boolean;
}

export const BLUR_MAX = 12;
export const VEIL_MAX = 80;

export const DEFAULT_PHOTO_SETTINGS: PhotoSettings = {
  fit: 'cover',
  blur: 2,
  veil: 25,
  pixelate: true,
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** 저장된 설정 JSON. 깨졌거나 모르는 값은 항목별로 기본값 */
export function readPhotoSettings(stored: string | null): PhotoSettings {
  let raw: unknown;
  try {
    raw = stored === null ? null : (JSON.parse(stored) as unknown);
  } catch {
    raw = null;
  }
  const obj = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_PHOTO_SETTINGS;
  return {
    fit: PHOTO_FITS.includes(obj['fit'] as PhotoFit) ? (obj['fit'] as PhotoFit) : d.fit,
    blur: clampInt(obj['blur'], 0, BLUR_MAX, d.blur),
    veil: clampInt(obj['veil'], 0, VEIL_MAX, d.veil),
    pixelate: typeof obj['pixelate'] === 'boolean' ? obj['pixelate'] : d.pixelate,
  };
}

const DATA_URL = /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;

/** 저장된 사진. 우리가 만든 형식(webp·jpeg·png base64 data URL)이고 상한 안일 때만 쓴다 */
export function readPhoto(stored: string | null): string | null {
  if (stored === null || stored.length > PHOTO_MAX_CHARS) return null;
  return DATA_URL.test(stored) ? stored : null;
}

/** 긴 변이 maxEdge를 넘으면 비율을 지켜 줄인 크기. 작은 사진은 키우지 않는다 */
export function scaledSize(
  width: number,
  height: number,
  maxEdge: number = PHOTO_MAX_EDGE,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const ratio = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 사진을 box에 놓을 자리. cover는 가득 채우고(잘림), contain은 전부 보이게(여백) 가운데 둔다 */
export function fitRect(
  imageWidth: number,
  imageHeight: number,
  boxWidth: number,
  boxHeight: number,
  fit: PhotoFit,
): Rect {
  const scaleX = boxWidth / imageWidth;
  const scaleY = boxHeight / imageHeight;
  const scale = fit === 'cover' ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  return { x: (boxWidth - width) / 2, y: (boxHeight - height) / 2, width, height };
}

/** 덮개 색: 주간은 흰색, 야간은 사무실 밤 색으로 덮어 그 위의 그림이 읽히게 한다 */
export function veilColor(theme: ThemeId, veil: number): string {
  const rgb = theme === 'night' ? '14,17,28' : '255,255,255';
  const alpha = clampInt(veil, 0, VEIL_MAX, 0) / 100;
  return `rgba(${rgb},${alpha.toFixed(2)})`;
}
