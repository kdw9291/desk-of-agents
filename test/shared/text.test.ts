import { describe, expect, it } from 'vitest';
import { PREVIEW_LIMIT, preview, stripControl, truncate } from '../../src/shared/text.js';

describe('truncate', () => {
  it('한도 이하면 그대로 둔다', () => {
    // then
    expect(truncate('abc', 3)).toBe('abc');
  });

  it('한도를 넘으면 한도-1자 + 말줄임표로 자른다', () => {
    // then
    expect(truncate('abcdef', 4)).toBe('abc…');
  });

  it('코드 포인트 기준으로 자르므로 이모지가 반쪽으로 깨지지 않는다', () => {
    // given
    const text = '😀'.repeat(5);
    // when
    const result = truncate(text, 3);
    // then
    expect(result).toBe('😀😀…');
    expect(result).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });

  it('한글은 글자 단위로 센다', () => {
    // then
    expect(truncate('가나다라마', 3)).toBe('가나…');
  });
});

describe('stripControl', () => {
  it.each([
    ['ANSI 색상 시퀀스', 'a\u001b[31mred\u001b[0mb', 'aredb'],
    ['남은 ESC', 'a\u001bb', 'ab'],
    ['C0 제어 문자', 'a\u0000\u0007b', 'ab'],
    ['C1 제어 문자', 'a\u0085\u009bb', 'ab'],
    ['DEL', 'a\u007fb', 'ab'],
    ['양방향 제어 문자', 'a‮b⁦c⁩', 'abc'],
    ['LRM·RLM', 'a‎b‏', 'ab'],
  ])('%s 를 제거한다', (_name, input, expected) => {
    // then
    expect(stripControl(input)).toBe(expected);
  });

  it('줄바꿈과 탭은 공백 하나로 바꾼다', () => {
    // then
    expect(stripControl('a\r\n\tb')).toBe('a b');
  });

  it('일반 텍스트·한글·이모지는 유지한다', () => {
    // then
    expect(stripControl('npm test 한글 😀 <b>')).toBe('npm test 한글 😀 <b>');
  });
});

describe('preview', () => {
  it('제어 문자 제거, 앞뒤 공백 정리 후 120자로 자른다', () => {
    // given
    const text = `  \u001b[1m${'x'.repeat(200)}  `;
    // when
    const result = preview(text);
    // then
    expect([...result]).toHaveLength(PREVIEW_LIMIT);
    expect(result.startsWith('xxx')).toBe(true);
  });

  it('문자열이 아니면 빈 문자열', () => {
    // then
    expect(preview(42)).toBe('');
    expect(preview(undefined)).toBe('');
  });
});
