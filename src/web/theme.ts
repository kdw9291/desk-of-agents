// 색 테마 선택: 사용자가 고른 값(자동·주간·야간)과 OS 설정으로 실제 테마를 정한다.
// DOM을 모르는 순수 함수라 표로 테스트한다. 저장·적용은 index.ts가 한다.

export type ThemeId = 'day' | 'night';
export type ThemeChoice = 'auto' | ThemeId;

export const THEME_CHOICES: readonly ThemeChoice[] = ['auto', 'day', 'night'];
export const THEME_KEY = 'desk-of-agents.theme';

export function isThemeChoice(value: unknown): value is ThemeChoice {
  return typeof value === 'string' && (THEME_CHOICES as readonly string[]).includes(value);
}

/** 저장된 값이 이상하면 자동으로 본다 */
export function readChoice(stored: string | null): ThemeChoice {
  return isThemeChoice(stored) ? stored : 'auto';
}

/** 자동이면 OS가 어두운 화면을 원할 때 야간 */
export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): ThemeId {
  if (choice === 'auto') return prefersDark ? 'night' : 'day';
  return choice;
}
