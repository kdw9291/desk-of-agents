import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { afterAll, describe, expect, it } from 'vitest';

// 프로젝트 tsconfig.json의 compilerOptions를 그대로 읽어 임시 파일을 검사한다.
const configPath = fileURLToPath(new URL('../../tsconfig.json', import.meta.url));
const { config } = ts.readConfigFile(configPath, (p) => ts.sys.readFile(p));
const { options } = ts.parseJsonConfigFileContent(config, ts.sys, join(configPath, '..'));

const workDir = mkdtempSync(join(tmpdir(), 'doa-typecheck-'));
// NodeNext 해석에서 임시 파일이 프로젝트와 같은 ESM으로 취급되게 한다.
writeFileSync(join(workDir, 'package.json'), '{"type":"module"}', 'utf8');
afterAll(() => rmSync(workDir, { recursive: true, force: true }));

function diagnosticsOf(source: string): number[] {
  const file = join(workDir, `case-${Math.random().toString(36).slice(2)}.ts`);
  writeFileSync(file, source, 'utf8');
  const program = ts.createProgram([file], { ...options, noEmit: true, types: [] });
  return ts.getPreEmitDiagnostics(program).map((d) => d.code);
}

describe('타입 검사 설정(strict)', () => {
  it('암시적 any 매개변수를 오류로 본다', () => {
    // when
    const codes = diagnosticsOf('export const f = (x) => x;\n');
    // then
    expect(codes).toContain(7006);
  });

  it('인덱스 접근 결과를 undefined 가능성으로 본다(noUncheckedIndexedAccess)', () => {
    // when
    const codes = diagnosticsOf('const a: number[] = [1];\nexport const n: number = a[0];\n');
    // then
    expect(codes).toContain(2322);
  });

  it('올바른 코드는 오류가 없다', () => {
    // when
    const codes = diagnosticsOf('export const add = (a: number, b: number): number => a + b;\n');
    // then
    expect(codes).toEqual([]);
  });
});
