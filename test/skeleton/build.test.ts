import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// npm test는 pretest로 빌드를 먼저 실행한다.
const dist = new URL('../../dist/', import.meta.url);

describe('빌드 산출물', () => {
  it('CLI 진입점 dist/cli.js가 shebang과 함께 생긴다', () => {
    // given
    const file = new URL('cli.js', dist);
    // then
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, 'utf8').startsWith('#!/usr/bin/env node')).toBe(true);
  });

  it('collector 단일 파일 dist/collector.mjs가 생긴다', () => {
    // then
    expect(existsSync(new URL('collector.mjs', dist))).toBe(true);
  });
});
