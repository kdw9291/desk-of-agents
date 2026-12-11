// cli: 실행 진입점. `npx desk-of-agents`로 로컬 서버를 띄우고 브라우저를 연다.
// install·uninstall은 hook 등록·해제, demo는 실제 데이터와 분리된 서버에서 가짜 시나리오 재생.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appDir, loadAssets, loadOrCreateConfig, startServer } from '../server/index.js';
import { PRODUCT_NAME } from '../shared/index.js';
import { homedir } from 'node:os';
import { httpPoster, playDemo, type DemoPlayer } from '../demo/index.js';
import { SettingsError } from './install.js';
import { install, uninstall, type Report } from './install-files.js';
import { browserCommand, parseArgs } from './options.js';

const here = dirname(fileURLToPath(import.meta.url));
/** demo 기본 포트: 실제 현황판(47821)과 동시에 띄울 수 있게 다르게 둔다 */
const DEMO_PORT = 47822;

const HELP = `${PRODUCT_NAME} — Claude Code 세션 현황판

사용법:
  npx ${PRODUCT_NAME} [--port <포트>] [--no-open]   현황판 서버 실행
  npx ${PRODUCT_NAME} install [--dry-run]           Claude Code hook 등록(~/.claude/settings.json)
  npx ${PRODUCT_NAME} uninstall [--dry-run]         hook 해제와 collector 삭제
  npx ${PRODUCT_NAME} demo [--port <포트>] [--no-open]  가짜 세션으로 화면 미리 보기(설치 불필요)

옵션:
  --port <포트>  서버 포트(기본 47821, 설정 파일에 저장. demo는 기본 47822, 저장 안 함)
  --no-open      브라우저를 열지 않음
  --dry-run      바뀔 내용만 보여 주고 파일은 쓰지 않음
  --help         도움말
  --version      버전
`;

function version(): string {
  try {
    const pkg = JSON.parse(readFileSync(join(here, '..', 'package.json'), 'utf8')) as {
      version?: string;
    };
    return pkg.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function openBrowser(url: string): void {
  const [command, args] = browserCommand(url);
  execFile(command, args, { windowsHide: true }, () => undefined).unref();
}

function printReport(command: 'install' | 'uninstall', report: Report): void {
  const lines: string[] = [];
  const verb = command === 'install' ? '등록' : '해제';
  if (report.dryRun) lines.push('(--dry-run: 파일을 바꾸지 않았습니다)');
  if (report.changed.length === 0) {
    lines.push(
      command === 'install'
        ? `이미 등록되어 있습니다: ${report.settingsPath}`
        : `등록된 hook이 없습니다: ${report.settingsPath}`,
    );
  } else {
    lines.push(`hook ${String(report.changed.length)}개 ${verb}: ${report.changed.join(', ')}`);
    lines.push(`설정 파일: ${report.settingsPath}`);
  }
  if (report.backupPath) lines.push(`백업: ${report.backupPath}`);
  lines.push(
    command === 'install'
      ? `collector: ${report.collectorPath}`
      : `collector 삭제: ${report.collectorPath}`,
  );
  if (command === 'install' && !report.dryRun) {
    lines.push('', `이제 새로 여는 Claude Code 세션부터 반영됩니다. 현황판: npx ${PRODUCT_NAME}`);
  }
  process.stdout.write(`${lines.join('\n')}\n`);
}

function runSetup(command: 'install' | 'uninstall', dryRun: boolean): void {
  const paths = {
    claudeDir: join(homedir(), '.claude'),
    appDir: appDir(),
    collectorSource: join(here, 'collector.mjs'),
  };
  try {
    const run = command === 'install' ? install : uninstall;
    printReport(command, run(paths, { dryRun, now: new Date() }));
  } catch (error) {
    const message = error instanceof SettingsError ? error.message : String(error);
    process.stderr.write(`${command} 실패: ${message}\n`);
    process.exitCode = 1;
  }
}

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv.slice(2));
  if (typeof parsed === 'string') {
    process.stderr.write(`${parsed}\n\n${HELP}`);
    process.exitCode = 2;
    return;
  }
  if (parsed.command === 'help') return void process.stdout.write(HELP);
  if (parsed.command === 'version') return void process.stdout.write(`${version()}\n`);
  if (parsed.command === 'install' || parsed.command === 'uninstall') {
    return runSetup(parsed.command, parsed.dryRun);
  }

  // demo는 실제 데이터와 분리한다: 설정·스냅샷 파일을 쓰지 않고 reconciler(실제 세션 조회)도 끈다.
  const demo = parsed.command === 'demo';
  const dir = demo ? null : appDir();
  const config = dir
    ? loadOrCreateConfig(dir, parsed.port)
    : { port: parsed.port ?? DEMO_PORT, token: randomBytes(24).toString('hex') };
  let server;
  try {
    server = await startServer({
      port: config.port,
      token: config.token,
      dataDir: dir,
      assets: loadAssets(join(here, 'web')),
      // 데모 세션은 가짜라 열 창이 없다
      ...(demo ? { runAgents: null, opener: null } : {}),
      onLog: (message) =>
        process.stderr.write(`[${PRODUCT_NAME}] ${message}
`),
    });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    process.stderr.write(
      code === 'EADDRINUSE'
        ? `포트 ${config.port}이(가) 이미 쓰이고 있습니다. 이미 실행 중인지 확인하거나 --port로 바꾸세요.\n`
        : `서버를 시작하지 못했습니다: ${String(code ?? error)}\n`,
    );
    process.exitCode = 1;
    return;
  }

  let player: DemoPlayer | null = null;
  if (demo) player = playDemo(httpPoster(server.port, config.token));
  const label = demo ? `${PRODUCT_NAME} 데모(가짜 세션)` : PRODUCT_NAME;
  process.stdout.write(`${label} 실행 중: ${server.url}\n종료: Ctrl+C\n`);
  if (parsed.open) openBrowser(server.url);

  const shutdown = (): void => {
    player?.stop();
    void server.close().then(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

void main();
