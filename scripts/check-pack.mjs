// npm 패키지에 허용한 파일만 들어가는지 검사한다.
// `npm pack --dry-run --json`의 파일 목록을 받아 허용 목록 밖의 경로가 있으면 실패한다.
// 진행 문서·소스·테스트·실험 로그가 실수로 배포되는 것을 막는다.
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ALLOWED_FILES = new Set(['package.json', 'README.md', 'README.ko.md', 'LICENSE']);
const ALLOWED_PREFIXES = ['dist/'];

/**
 * 허용 목록 밖의 경로를 돌려준다.
 * @param {readonly string[]} paths 패키지에 들어갈 파일 경로(슬래시 구분)
 * @returns {string[]}
 */
export function findDisallowed(paths) {
  return paths.filter(
    (p) => !ALLOWED_FILES.has(p) && !ALLOWED_PREFIXES.some((prefix) => p.startsWith(prefix)),
  );
}

/**
 * `npm pack --dry-run --json` 출력에서 파일 경로를 꺼낸다.
 * @param {string} json
 * @returns {string[]}
 */
export function packedPaths(json) {
  const parsed = JSON.parse(json);
  const first = Array.isArray(parsed) ? parsed[0] : undefined;
  if (!first || !Array.isArray(first.files))
    throw new Error('npm pack 출력 형식이 예상과 다릅니다.');
  return first.files.map((f) => String(f.path).replaceAll('\\', '/'));
}

function runNpmPack() {
  // Windows에서 npm은 .cmd라 셸 없이 실행할 수 없다. npm이 넘겨주는 npm-cli 경로를 node로 직접 실행한다.
  const npmCli = process.env.npm_execpath;
  if (!npmCli) throw new Error('npm run check:pack 으로 실행하세요(npm_execpath 없음).');
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [npmCli, 'pack', '--dry-run', '--json', '--ignore-scripts'],
      { cwd: fileURLToPath(new URL('..', import.meta.url)), maxBuffer: 10 * 1024 * 1024 },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });
}

async function main() {
  const paths = packedPaths(await runNpmPack());
  const bad = findDisallowed(paths);
  if (bad.length > 0) {
    console.error(
      `허용되지 않은 파일이 패키지에 들어 있습니다:\n${bad.map((p) => `  - ${p}`).join('\n')}`,
    );
    process.exitCode = 1;
    return;
  }
  console.log(`check:pack 통과 (${paths.length}개 파일)`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
