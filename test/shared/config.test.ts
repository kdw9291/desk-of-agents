import { describe, expect, it } from 'vitest';
import { parseConfig } from '../../src/shared/config.js';

const token = 'a'.repeat(32);

describe('parseConfig', () => {
  it('포트와 토큰이 올바르면 그대로 돌려준다', () => {
    // then
    expect(parseConfig({ port: 47800, token })).toEqual({ port: 47800, token });
  });

  it.each([
    ['포트가 문자열', { port: '47800', token }],
    ['포트가 1024 미만', { port: 80, token }],
    ['포트가 범위 밖', { port: 70000, token }],
    ['포트가 소수', { port: 47800.5, token }],
    ['토큰이 짧음', { port: 47800, token: 'short' }],
    ['토큰 없음', { port: 47800 }],
    ['null', null],
  ])('%s 이면 null', (_name, value) => {
    // then
    expect(parseConfig(value)).toBeNull();
  });
});
