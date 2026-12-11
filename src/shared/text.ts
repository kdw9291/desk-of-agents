// 신뢰할 수 없는 텍스트를 화면·터미널에 안전하게 보여 주기 위한 유틸.
// 근거: .dev-flow/design/04-data-privacy.md §2(120자), §5.5(제어 문자)

/** 화면에 남기는 텍스트 최대 길이(코드 포인트) */
export const PREVIEW_LIMIT = 120;

const ELLIPSIS = '…';

/** 코드 포인트 기준으로 자른다. 넘치면 마지막 한 자리를 말줄임표로 쓴다. */
export function truncate(text: string, limit: number): string {
  const points = Array.from(text);
  if (points.length <= limit) return text;
  return points.slice(0, Math.max(0, limit - 1)).join('') + ELLIPSIS;
}

// ESC [ 파라미터 중간 최종  — 각 부분이 문자 클래스라 백트래킹 폭주가 없다.
// eslint-disable-next-line no-control-regex
const ANSI_CSI = /\u001b\[[0-?]*[ -/]*[@-~]/g;
const LINE_BREAKS = /[\r\n\t]+/g;
// C0(줄바꿈·탭 제외는 위에서 처리), DEL, C1, LRM·RLM, 양방향 embedding/override/isolate
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g;

/** 터미널 제어 시퀀스와 제어 문자를 지운다. 줄바꿈·탭은 공백 하나로 바꾼다. */
export function stripControl(text: string): string {
  return text.replace(ANSI_CSI, '').replace(LINE_BREAKS, ' ').replace(CONTROL, '');
}

/** 표시용 미리보기: 제어 문자 제거 → 앞뒤 공백 정리 → 120자. 문자열이 아니면 빈 문자열. */
export function preview(value: unknown, limit = PREVIEW_LIMIT): string {
  if (typeof value !== 'string') return '';
  return truncate(stripControl(value).trim(), limit);
}
