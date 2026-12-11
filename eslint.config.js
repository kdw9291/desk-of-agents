// ESLint 설정. 보안 규칙(위험 DOM API, 셸 경유 명령)과 모듈 의존 방향을 강제한다.
// 근거: .dev-flow/design/01-architecture.md §3, 04-data-privacy.md §5
import { builtinModules } from 'node:module';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const DANGEROUS_DOM = [
  {
    selector: 'MemberExpression[property.name=/^(innerHTML|outerHTML)$/]',
    message: '신뢰할 수 없는 텍스트가 HTML로 해석됩니다. textContent를 쓰세요.',
  },
  {
    selector: 'MemberExpression[property.value=/^(innerHTML|outerHTML)$/]',
    message: '신뢰할 수 없는 텍스트가 HTML로 해석됩니다. textContent를 쓰세요.',
  },
  {
    selector: "CallExpression[callee.property.name='insertAdjacentHTML']",
    message: 'insertAdjacentHTML 대신 DOM 노드와 textContent를 쓰세요.',
  },
  {
    selector:
      "CallExpression[callee.object.name='document'][callee.property.name=/^(write|writeln)$/]",
    message: 'document.write는 쓰지 않습니다.',
  },
];

// 셸을 거치는 실행 함수는 어디서든 금지한다(인자 배열을 받는 execFile/spawn만 허용).
const NO_SHELL_EXEC = ['node:child_process', 'child_process'].map((name) => ({
  name,
  importNames: ['exec', 'execSync'],
  message: '셸 문자열 실행은 금지입니다. execFile/spawn에 인자 배열을 넘기세요.',
}));

const NODE_BUILTINS = [...builtinModules, ...builtinModules.map((m) => `node:${m}`)];

const modules = ['shared', 'collector', 'core', 'server', 'cli', 'demo', 'web'];

/** 모듈별로 import해도 되는 내부 모듈과 Node 내장 모듈 허용 여부 */
const ALLOWED = {
  shared: { modules: [], node: false },
  collector: { modules: ['shared'], node: true },
  core: { modules: ['shared'], node: false },
  server: { modules: ['core', 'shared'], node: true },
  cli: { modules: ['server', 'core', 'shared', 'demo'], node: true },
  demo: { modules: ['shared'], node: true },
  web: { modules: ['shared'], node: false },
};

function dependencyRules(name) {
  const { modules: allowed, node } = ALLOWED[name];
  const forbidden = modules.filter((m) => m !== name && !allowed.includes(m));
  const patterns = forbidden.length
    ? [
        {
          group: forbidden.flatMap((m) => [`**/${m}`, `**/${m}/**`]),
          message: `${name} 모듈은 ${allowed.join(', ') || '다른 내부 모듈'}만 import할 수 있습니다.`,
        },
      ]
    : [];
  const paths = [...NO_SHELL_EXEC];
  if (!node) {
    paths.push(
      ...NODE_BUILTINS.map((builtin) => ({
        name: builtin,
        message: `${name} 모듈은 IO를 하지 않습니다(Node 내장 모듈 금지).`,
      })),
    );
  }
  return {
    files: [`src/${name}/**/*.ts`],
    rules: { 'no-restricted-imports': ['error', { paths, patterns }] },
  };
}

// 화면 안쪽 경계: 장면 모델·스프라이트는 스킨을 모르고(스킨 → 장면 방향만), 스킨끼리는 서로 모른다.
// 스킨은 DOM 코드(src/web/dom)도 import하지 않는다. 근거: PROJECT.md 결정 "렌더링 구조"
const SKINS = ['office', 'kitchen'];

function webRule(files, extraGroups, message) {
  const rule = dependencyRules('web');
  rule.files = files;
  rule.rules['no-restricted-imports'][1].patterns.push({ group: extraGroups, message });
  return rule;
}

const webBoundaries = [
  webRule(
    ['src/web/scene/**/*.ts', 'src/web/render/sprite.ts', 'src/web/render/painter.ts'],
    ['**/skins', '**/skins/**', '**/dom/**'],
    '장면 모델·스프라이트는 스킨과 DOM을 몰라야 합니다(스킨이 장면을 import하는 방향만 허용).',
  ),
  ...SKINS.map((skin) =>
    webRule(
      [`src/web/skins/${skin}/**/*.ts`],
      [
        // import 문자열로 판정하므로 '../kitchen/x.js' 같은 상대 경로도 잡도록 이름으로 막는다.
        ...SKINS.filter((other) => other !== skin).flatMap((o) => [`**/${o}`, `**/${o}/**`]),
        '**/dom/**',
      ],
      '스킨은 다른 스킨이나 DOM 코드를 import하지 않습니다. 공통 부분은 scene/·render/로 옮기세요.',
    ),
  ),
];

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', 'coverage/', 'hook-lab/', '.dev-flow/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      'no-restricted-syntax': ['error', ...DANGEROUS_DOM],
      'no-restricted-imports': ['error', { paths: NO_SHELL_EXEC }],
    },
  },
  ...modules.map(dependencyRules),
  ...webBoundaries,
  {
    // 설정·스크립트 파일은 Node에서 실행된다.
    files: ['*.js', 'scripts/**/*.mjs'],
    languageOptions: {
      globals: { URL: 'readonly', process: 'readonly', console: 'readonly' },
    },
  },
);
