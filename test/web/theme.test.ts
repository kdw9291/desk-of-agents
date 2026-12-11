import { describe, expect, it } from 'vitest';
import { readChoice, resolveTheme } from '../../src/web/theme.js';

describe('테마 선택', () => {
  it.each([
    ['auto', false, 'day'],
    ['auto', true, 'night'],
    ['day', true, 'day'],
    ['night', false, 'night'],
  ] as const)('%s + OS 어두움 %s → %s', (choice, prefersDark, expected) => {
    // then
    expect(resolveTheme(choice, prefersDark)).toBe(expected);
  });

  it.each([
    [null, 'auto'],
    ['night', 'night'],
    ['day', 'day'],
    ['auto', 'auto'],
    ['purple', 'auto'],
    ['', 'auto'],
  ] as const)('저장값 %o → %s', (stored, expected) => {
    // then
    expect(readChoice(stored)).toBe(expected);
  });
});
