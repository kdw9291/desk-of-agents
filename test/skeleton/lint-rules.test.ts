import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// 규칙이 조용히 꺼지면 이 테스트가 실패한다(규칙 자체를 검증하는 테스트).
const cwd = fileURLToPath(new URL('../../', import.meta.url));
const eslint = new ESLint({ cwd });

async function ruleIdsOf(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).filter((m) => m.severity === 2).map((m) => m.ruleId ?? 'fatal');
}

describe('위험한 DOM API 금지', () => {
  it.each([
    ['el.innerHTML = html;', 'innerHTML 대입'],
    ["el['innerHTML'] = html;", 'innerHTML 계산 속성'],
    ['el.outerHTML = html;', 'outerHTML 대입'],
    ["el.insertAdjacentHTML('beforeend', html);", 'insertAdjacentHTML'],
    ['document.write(html);', 'document.write'],
    ['document.writeln(html);', 'document.writeln'],
  ])('%s (%s)는 오류다', async (statement) => {
    // given
    const code = `declare const el: any; declare const html: string;\n${statement}\nexport {};\n`;
    // when
    const ids = await ruleIdsOf(code, 'src/web/sample.ts');
    // then
    expect(ids).toContain('no-restricted-syntax');
  });

  it('textContent는 허용한다', async () => {
    // given
    const code = 'declare const el: { textContent: string };\nel.textContent = "hi";\nexport {};\n';
    // then
    expect(await ruleIdsOf(code, 'src/web/sample.ts')).toEqual([]);
  });
});

describe('셸을 거치는 명령 실행 금지', () => {
  it.each(['exec', 'execSync'])('node:child_process의 %s import는 오류다', async (name) => {
    // given
    const code = `import { ${name} } from 'node:child_process';\nexport const f = ${name};\n`;
    // then
    expect(await ruleIdsOf(code, 'src/server/sample.ts')).toContain('no-restricted-imports');
  });

  it('execFile은 허용한다', async () => {
    // given
    const code = "import { execFile } from 'node:child_process';\nexport const f = execFile;\n";
    // then
    expect(await ruleIdsOf(code, 'src/server/sample.ts')).toEqual([]);
  });
});

describe('모듈 의존 방향', () => {
  it.each([
    ['src/core/a.ts', "import { x } from '../server/index.js';"],
    ['src/core/a.ts', "import { x } from '../cli/index.js';"],
    ['src/core/a.ts', "import { x } from '../collector/index.js';"],
    ['src/core/a.ts', "import { readFileSync as x } from 'node:fs';"],
    ['src/core/a.ts', "import { readFileSync as x } from 'fs';"],
    ['src/collector/a.ts', "import { x } from '../core/index.js';"],
    ['src/collector/a.ts', "import { x } from '../server/index.js';"],
    ['src/shared/a.ts', "import { x } from '../core/index.js';"],
    ['src/web/a.ts', "import { x } from '../core/index.js';"],
    ['src/web/a.ts', "import { x } from '../server/index.js';"],
    ['src/demo/a.ts', "import { x } from '../core/index.js';"],
    ['src/server/a.ts', "import { x } from '../cli/index.js';"],
    ['src/web/scene/a.ts', "import { x } from '../skins/types.js';"],
    ['src/web/scene/a.ts', "import { x } from '../dom/canvas-painter.js';"],
    ['src/web/render/sprite.ts', "import { x } from '../skins/office/index.js';"],
    ['src/web/skins/office/a.ts', "import { x } from '../kitchen/index.js';"],
    ['src/web/skins/kitchen/a.ts', "import { x } from '../office/sprites.js';"],
    ['src/web/skins/office/a.ts', "import { x } from '../../dom/canvas-painter.js';"],
    ['src/web/skins/office/a.ts', "import { x } from '../../../core/index.js';"],
  ])('%s 에서 %s 는 오류다', async (filePath, statement) => {
    // given
    const code = `${statement}\nexport const y = x;\n`;
    // then
    expect(await ruleIdsOf(code, filePath)).toContain('no-restricted-imports');
  });

  it.each([
    ['src/core/a.ts', "import { x } from '../shared/index.js';"],
    ['src/core/a.ts', "import { x } from './facts.js';"],
    ['src/collector/a.ts', "import { x } from '../shared/index.js';"],
    ['src/collector/a.ts', "import { readFileSync as x } from 'node:fs';"],
    ['src/server/a.ts', "import { x } from '../core/index.js';"],
    ['src/cli/a.ts', "import { x } from '../server/index.js';"],
    ['src/cli/a.ts', "import { x } from '../demo/index.js';"],
    ['src/web/a.ts', "import { x } from '../shared/index.js';"],
    ['src/web/skins/office/a.ts', "import { x } from '../types.js';"],
    ['src/web/skins/office/a.ts', "import { x } from '../../scene/model.js';"],
    ['src/web/skins/kitchen/a.ts', "import { x } from '../../render/sprite.js';"],
    ['src/web/render/renderer.ts', "import { x } from '../skins/types.js';"],
  ])('%s 에서 %s 는 허용한다', async (filePath, statement) => {
    // given
    const code = `${statement}\nexport const y = x;\n`;
    // then
    expect(await ruleIdsOf(code, filePath)).toEqual([]);
  });
});
