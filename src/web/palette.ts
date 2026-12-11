// 상태 칩 색. 모든 글자·배경 조합은 명도 대비 4.5:1 이상이어야 한다(테스트로 확인).
import type { SessionStatus } from '../shared/view.js';

/** 칩 색. 칩 글자(상태 이름)는 언어마다 다르므로 i18n의 status에서 가져온다 */
export interface Chip {
  fg: string;
  bg: string;
}

export const STATUS_CHIPS: Readonly<Record<SessionStatus, Chip>> = {
  working: { fg: '#1e3a8a', bg: '#dbeafe' },
  needs_input: { fg: '#991b1b', bg: '#fee2e2' },
  done: { fg: '#166534', bg: '#dcfce7' },
  idle: { fg: '#374151', bg: '#f3f4f6' },
  failed: { fg: '#9a3412', bg: '#ffedd5' },
  stale: { fg: '#4b5563', bg: '#e5e7eb' },
  ended: { fg: '#4b5563', bg: '#f3f4f6' },
};

/** 메시지 목록 상태 칩(상태 칩과 같은 색 규칙) */
export const MESSAGE_CHIPS: Readonly<
  Record<'failed' | 'awaiting' | 'replied' | 'cannot_reply', Chip>
> = {
  awaiting: STATUS_CHIPS.needs_input,
  replied: STATUS_CHIPS.done,
  cannot_reply: STATUS_CHIPS.stale,
  failed: STATUS_CHIPS.failed,
};

/** 본문 글자·배경과 보조 글자. CSS 변수와 같은 값이다(테스트로 확인) */
export interface PageColors {
  text: string;
  muted: string;
  background: string;
  surface: string;
  warn: string;
  danger: string;
  border: string;
  borderStrong: string;
  highlight: string;
}

export const PAGE_THEMES: Readonly<Record<'day' | 'night', PageColors>> = {
  day: {
    text: '#111827',
    muted: '#4b5563',
    background: '#f9fafb',
    surface: '#ffffff',
    warn: '#b45309',
    danger: '#b91c1c',
    border: '#e5e7eb',
    borderStrong: '#d1d5db',
    highlight: '#fef3c7',
  },
  night: {
    text: '#e5e7eb',
    muted: '#a1a7b3',
    background: '#0f1117',
    surface: '#181b24',
    warn: '#fbbf24',
    danger: '#f87171',
    border: '#2a2f3c',
    borderStrong: '#3a4050',
    highlight: '#3d3417',
  },
};

/** 주간 페이지 색(이전 이름) */
export const PAGE_COLORS = PAGE_THEMES.day;

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  return (
    0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
  );
}

/** WCAG 2 명도 대비 */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
