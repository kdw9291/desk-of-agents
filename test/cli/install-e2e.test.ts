// 설치부터 해제까지 종단 간 확인(빌드 결과 사용).
// 가짜 홈 폴더에서 install → 서버 실행 → settings.json에 등록된 명령을 셸로 그대로 실행
// (Claude Code가 hook을 실행하는 방식) → 화면 API 반영 → uninstall 후 원상 복구.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HOME_ENV } from '../../src/shared/config.js';
import { freePort } from './free-port.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const cli = join(root, 'dist/cli.js');
let port = 0;

let home: string;
let env: NodeJS.ProcessEnv;
let server: ChildProcess | null = null;

const ORIGINAL = {
  model: 'opus',
  hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo done' }] }] },
};

function settingsPath(): string {
  return join(home, '.claude', 'settings.json');
}

function runCli(...args: string[]): string {
  const result = spawnSync(process.execPath, [cli, ...args], { env, encoding: 'utf8' });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout;
}

function getState(): Promise<{ sessions: { name: string; status: string }[] }> {
  return new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port, path: '/api/state' }, (res) => {
      let body = '';
      res.on('data', (c: Buffer) => (body += c.toString()));
      res.on('end', () =>
        resolve(JSON.parse(body) as { sessions: { name: string; status: string }[] }),
      );
    })
      .on('error', reject)
      .end();
  });
}

/** settings.json에 등록된 명령 문자열을 셸로 실행하고 hook JSON을 stdin으로 넘긴다 */
function runRegisteredHook(event: string, payload: Record<string, unknown>): Promise<string> {
  const settings = JSON.parse(readFileSync(settingsPath(), 'utf8')) as {
    hooks: Record<string, { hooks: { command: string }[] }[]>;
  };
  const command = settings.hooks[event]
    ?.flatMap((g) => g.hooks)
    .find((h) => h.command.includes('.desk-of-agents/collector.mjs'))?.command;
  expect(command).toBeDefined();
  return new Promise((resolve) => {
    const child = spawn(command ?? '', { shell: true, env });
    let out = '';
    child.stdout.on('data', (c: Buffer) => (out += c.toString()));
    child.stderr.on('data', (c: Buffer) => (out += c.toString()));
    child.on('close', (code) => resolve(`${String(code)}|${out}`));
    child.stdin.end(JSON.stringify({ hook_event_name: event, ...payload }));
  });
}

beforeAll(async () => {
  port = await freePort();
  home = mkdtempSync(join(tmpdir(), 'doa-e2e-'));
  mkdirSync(join(home, '.claude'));
  writeFileSync(settingsPath(), JSON.stringify(ORIGINAL, null, 2));
  env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env[HOME_ENV];
});

afterAll(() => {
  server?.kill();
  rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('install → hook 실행 → 화면 반영 → uninstall (종단 간)', () => {
  it('install이 collector를 복사하고 hook 15종을 등록한다', () => {
    // when
    const out = runCli('install');
    // then
    expect(out).toContain('hook 15개 등록');
    expect(existsSync(join(home, '.desk-of-agents', 'collector.mjs'))).toBe(true);
    const settings = JSON.parse(readFileSync(settingsPath(), 'utf8')) as Record<string, unknown>;
    expect(settings['model']).toBe('opus');
    expect(Object.keys(settings['hooks'] as object)).toHaveLength(15);
  });

  it('등록된 명령을 그대로 실행하면 서버 화면에 세션이 나타나고, hook은 아무것도 출력하지 않는다', async () => {
    // given
    server = spawn(process.execPath, [cli, '--no-open', '--port', String(port)], { env });
    let log = '';
    server.stdout?.on('data', (c: Buffer) => (log += c.toString()));
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`서버 시작 안 됨: ${log}`)), 10_000);
      const check = setInterval(() => {
        if (log.includes('실행 중')) {
          clearTimeout(timer);
          clearInterval(check);
          resolve();
        }
      }, 50);
    });
    // when
    const result = await runRegisteredHook('UserPromptSubmit', {
      session_id: 'e2e-install',
      prompt_id: 'p1',
      session_title: 'installed-session',
      prompt: 'hello',
    });
    await new Promise((r) => setTimeout(r, 600));
    // then
    expect(result).toBe('0|');
    expect((await getState()).sessions).toEqual([
      expect.objectContaining({ name: 'installed-session', status: 'working' }),
    ]);
  }, 20_000);

  it('서버가 꺼져 있어도 hook은 조용히 종료 코드 0으로 끝난다', async () => {
    // given
    server?.kill();
    server = null;
    await new Promise((r) => setTimeout(r, 300));
    // when
    const result = await runRegisteredHook('Stop', { session_id: 'e2e-install', prompt_id: 'p1' });
    // then
    expect(result).toBe('0|');
  }, 10_000);

  it('uninstall 후 설정이 원래대로 돌아오고 collector가 지워진다', () => {
    // when
    const out = runCli('uninstall');
    // then
    expect(out).toContain('hook 15개 해제');
    expect(JSON.parse(readFileSync(settingsPath(), 'utf8'))).toEqual(ORIGINAL);
    expect(existsSync(join(home, '.desk-of-agents', 'collector.mjs'))).toBe(false);
  });
});
