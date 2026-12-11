// 스킨이 그림을 그리는 유일한 통로. 스킨은 Canvas·DOM을 직접 모르고 이 인터페이스만 쓴다.
// 덕분에 스킨을 기록용 Painter로 테스트할 수 있고, 스킨이 DOM을 건드릴 길이 막힌다.
// Java로 치면 Graphics2D 같은 그리기 추상화다.

export interface TextStyle {
  /** 논리 픽셀 단위 글자 크기 */
  size: number;
  color: string;
  weight?: number;
  align?: 'left' | 'center' | 'right';
}

export interface Painter {
  /** 정수 좌표로 반올림한 사각형 */
  rect(x: number, y: number, width: number, height: number, color: string): void;
  /** 세로 가운데 정렬 텍스트(신뢰할 수 없는 문자열도 그림으로만 그려지므로 안전) */
  text(value: string, x: number, y: number, style: TextStyle): void;
  /** 텍스트 폭(논리 픽셀) */
  measure(value: string, style: TextStyle): number;
  /** draw 안에서 그리는 것에 투명도를 곱한다 */
  withAlpha(alpha: number, draw: () => void): void;
}

export const FONT_FAMILY = "'Malgun Gothic', 'Apple SD Gothic Neo', system-ui, sans-serif";

export function fontOf(style: TextStyle): string {
  return `${style.weight ?? 600} ${style.size}px ${FONT_FAMILY}`;
}
