import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { findDisallowed, packedPaths } from '../../scripts/check-pack.mjs';

describe('findDisallowed', () => {
  it('dist/, package.json, README(영/한), LICENSE만 있으면 통과한다', () => {
    // given
    const paths = [
      'package.json',
      'README.md',
      'README.ko.md',
      'LICENSE',
      'dist/cli.js',
      'dist/collector.mjs',
    ];
    // then
    expect(findDisallowed(paths)).toEqual([]);
  });

  it.each([
    'src/core/index.ts',
    'test/skeleton/build.test.ts',
    'hook-lab/logs/a.jsonl',
    '.dev-flow/tickets/PIX-1.md',
    'PROJECT.md',
    'STATUS.md',
    'CLAUDE.md',
    'AGENTS.md',
    'distribution.txt',
    'docs/media/office.gif',
    'docs/skins.md',
  ])('%s 가 있으면 실패한다', (path) => {
    // then
    expect(findDisallowed(['package.json', path])).toEqual([path]);
  });
});

describe('packedPaths', () => {
  it('npm pack JSON에서 경로를 꺼내고 역슬래시를 슬래시로 바꾼다', () => {
    // given
    const json = JSON.stringify([{ files: [{ path: 'dist\\cli.js' }, { path: 'LICENSE' }] }]);
    // then
    expect(packedPaths(json)).toEqual(['dist/cli.js', 'LICENSE']);
  });

  it('형식이 다르면 오류를 낸다', () => {
    // then
    expect(() => packedPaths('{}')).toThrow();
  });
});

describe('npm run check:pack', () => {
  it('현재 패키지는 통과한다', async () => {
    // given
    const script = fileURLToPath(new URL('../../scripts/check-pack.mjs', import.meta.url));
    // when
    const { stdout } = await promisify(execFile)(process.execPath, [script], { env: process.env });
    // then
    expect(stdout).toContain('check:pack 통과');
  }, 60_000);
});
