import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = new URL('../../', import.meta.url);
const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')) as Record<
  string,
  unknown
>;

describe('package.json', () => {
  it('이름·실행 명령·라이선스가 desk-of-agents와 MIT다', () => {
    // then
    expect(pkg['name']).toBe('desk-of-agents');
    expect(pkg['bin']).toEqual({ 'desk-of-agents': 'dist/cli.js' });
    expect(pkg['license']).toBe('MIT');
  });

  it('런타임 의존성이 없다', () => {
    // then
    expect(Object.keys((pkg['dependencies'] as object | undefined) ?? {})).toEqual([]);
  });

  it('ESM 패키지이고 Node 22 이상을 요구한다', () => {
    // then
    expect(pkg['type']).toBe('module');
    expect(pkg['engines']).toEqual({ node: '>=22' });
  });

  it('npm 스크립트에 셸 전용 명령을 쓰지 않는다', () => {
    // given
    const scripts = Object.values(pkg['scripts'] as Record<string, string>);
    // then
    for (const script of scripts) {
      expect(script).not.toMatch(/\brm\s+-|\bcp\s+-|\bmkdir\s+-p\b|\bexport\s+\w+=|\$\w+/);
    }
  });
});

describe('src 모듈 구조', () => {
  it.each(['shared', 'collector', 'core', 'server', 'cli', 'demo', 'web'])(
    '%s 모듈 진입 파일이 있다',
    (name) => {
      // then
      expect(existsSync(new URL(`src/${name}/index.ts`, root))).toBe(true);
    },
  );
});
