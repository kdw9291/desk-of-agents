import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// collector는 ~/.desk-of-agents/에 파일 하나로 복사돼 실행된다.
// 그래서 빌드 결과는 Node 내장 모듈(node:*) 외에는 아무것도 import하면 안 된다.
const SPECIFIER_PATTERNS = [
  /\bimport\s+[^'"()]*?\bfrom\s*['"]([^'"]+)['"]/g, // import x from '...'
  /\bexport\s+[^'"()]*?\bfrom\s*['"]([^'"]+)['"]/g, // export x from '...'
  /\bimport\s*['"]([^'"]+)['"]/g, // import '...'
  /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g, // import('...')
  /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g, // require('...')
];

function nonBuiltinImports(code: string): string[] {
  const found = new Set<string>();
  for (const pattern of SPECIFIER_PATTERNS) {
    for (const match of code.matchAll(pattern)) {
      const specifier = match[1];
      if (specifier !== undefined && !specifier.startsWith('node:')) found.add(specifier);
    }
  }
  return [...found];
}

describe('nonBuiltinImports (검사 도구 자체)', () => {
  it.each([
    ["import { a } from './shared/index.js';", './shared/index.js'],
    ["export { a } from '../core/x.js';", '../core/x.js'],
    ["import 'some-package';", 'some-package'],
    ["const m = await import('./lazy.js');", './lazy.js'],
    ["const fs = require('fs');", 'fs'],
  ])('%s 를 위반으로 찾는다', (code, expected) => {
    // when
    const result = nonBuiltinImports(code);
    // then
    expect(result).toEqual([expected]);
  });

  it('node: 내장 모듈 import는 허용한다', () => {
    // given
    const code = "import { readFileSync } from 'node:fs';\nimport http from 'node:http';";
    // then
    expect(nonBuiltinImports(code)).toEqual([]);
  });
});

describe('dist/collector.mjs', () => {
  it('Node 내장 모듈 외의 import가 없다(단일 파일)', () => {
    // given
    const code = readFileSync(new URL('../../dist/collector.mjs', import.meta.url), 'utf8');
    // then
    expect(nonBuiltinImports(code)).toEqual([]);
  });
});
