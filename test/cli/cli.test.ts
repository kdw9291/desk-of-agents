import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { browserCommand, parseArgs } from '../../src/cli/options.js';
import { HOME_ENV } from '../../src/shared/config.js';
import { freePort } from './free-port.js';

describe('parseArgs', () => {
  it.each<[string[], unknown]>([
    [[], { command: 'start', port: undefined, open: true, dryRun: false }],
    [
      ['--port', '50000', '--no-open'],
      { command: 'start', port: 50000, open: false, dryRun: false },
    ],
    [['--help'], { command: 'help', port: undefined, open: true, dryRun: false }],
    [['-v'], { command: 'version', port: undefined, open: true, dryRun: false }],
    [['install'], { command: 'install', port: undefined, open: true, dryRun: false }],
    [
      ['demo', '--port', '50001', '--no-open'],
      { command: 'demo', port: 50001, open: false, dryRun: false },
    ],
    [
      ['uninstall', '--dry-run'],
      { command: 'uninstall', port: undefined, open: true, dryRun: true },
    ],
  ])('%o', (args, expected) => {
    // then
    expect(parseArgs(args)).toEqual(expected);
  });

  it.each([
    [['--port', '80']],
    [['--port', 'abc']],
    [['--port']],
    [['--evil']],
    [['--dry-run']],
    [['install', '--port', '50000']],
    [['--no-open', 'install']],
    [['demo', '--dry-run']],
  ])('%o 는 오류 문구', (args) => {
    // then
    expect(typeof parseArgs(args)).toBe('string');
  });
});

describe('browserCommand', () => {
  it.each([
    ['win32', 'rundll32', ['url.dll,FileProtocolHandler', 'http://127.0.0.1:47821/']],
    ['darwin', 'open', ['http://127.0.0.1:47821/']],
    ['linux', 'xdg-open', ['http://127.0.0.1:47821/']],
  ] as const)('%s → 셸 없이 인자 배열', (platform, command, args) => {
    // then
    expect(browserCommand('http://127.0.0.1:47821/', platform)).toEqual([command, args]);
  });

  it.each(['http://evil.example/', 'http://127.0.0.1:47821/&calc', 'file:///etc/passwd'])(
    '고정 형식이 아닌 URL %s 는 거부한다',
    (url) => {
      // then
      expect(() => browserCommand(url, 'win32')).toThrow();
    },
  );
});

// 빌드된 CLI를 실제로 띄우고, 빌드된 collector로 이벤트를 보내 화면 API에 반영되는지 끝까지 확인한다.
describe('npx desk-of-agents (빌드 결과 종단 간)', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  let port = 0;
  let home: string;
  let child: ChildProcess;
  let output = '';

  function get(path: string): Promise<{ status: number; body: string; type: string }> {
    return new Promise((resolve, reject) => {
      request({ host: '127.0.0.1', port, path }, (res) => {
        let body = '';
        res.on('data', (c: Buffer) => (body += c.toString()));
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, body, type: String(res.headers['content-type']) }),
        );
      })
        .on('error', reject)
        .end();
    });
  }

  beforeAll(async () => {
    port = await freePort();
    home = mkdtempSync(join(tmpdir(), 'doa-cli-'));
    child = spawn(
      process.execPath,
      [join(root, 'dist/cli.js'), '--no-open', '--port', String(port)],
      {
        env: { ...process.env, [HOME_ENV]: home, PATH: '' },
      },
    );
    child.stdout?.on('data', (c: Buffer) => (output += c.toString()));
    child.stderr?.on('data', (c: Buffer) => (output += c.toString()));
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`시작 안 됨: ${output}`)), 10_000);
      const check = setInterval(() => {
        if (output.includes('실행 중')) {
          clearTimeout(timer);
          clearInterval(check);
          resolve();
        }
      }, 50);
    });
  }, 15_000);

  afterAll(async () => {
    // 서버는 끝날 때 스냅샷을 쓴다. 프로세스가 끝난 뒤에 지워야 폴더가 비지 않았다는 오류가 없다.
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
      child.kill();
      await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5_000))]);
    }
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  it('주소를 출력하고 config.json에 포트와 토큰을 만든다', () => {
    // then
    expect(output).toContain(`http://127.0.0.1:${port}/`);
    const config = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')) as {
      port: number;
      token: string;
    };
    expect(config.port).toBe(port);
    expect(config.token).toMatch(/^[0-9a-f]{64}$/);
    expect(output).not.toContain(config.token);
  });

  it('화면 파일을 제공한다', async () => {
    // when
    const html = await get('/');
    const js = await get('/assets/app.js');
    const css = await get('/assets/app.css');
    // then
    expect(html.status).toBe(200);
    expect(html.body).toContain('/assets/app.js');
    expect(js.type).toContain('text/javascript');
    expect(css.type).toContain('text/css');
  });

  it('collector가 보낸 이벤트가 /api/state에 나타난다', async () => {
    // given
    const hook = JSON.stringify({
      session_id: 'e2e',
      hook_event_name: 'UserPromptSubmit',
      prompt_id: 'p1',
      session_title: 'e2e-session',
      prompt: '안녕',
    });
    // when
    await new Promise<void>((resolve) => {
      const collector = spawn(process.execPath, [join(root, 'dist/collector.mjs')], {
        env: { [HOME_ENV]: home, PATH: '' },
      });
      collector.on('close', () => resolve());
      collector.stdin.end(hook);
    });
    await new Promise((r) => setTimeout(r, 600)); // 정렬 버퍼(250ms) + 묶음 전송
    const state = JSON.parse((await get('/api/state')).body) as {
      sessions: { name: string; status: string }[];
    };
    // then
    expect(state.sessions).toEqual([
      expect.objectContaining({ name: 'e2e-session', status: 'working' }),
    ]);
  });

  it('reconciler는 claude CLI가 없으면 꺼졌다고 알린다(PATH 비움)', async () => {
    // given: 브라우저가 연결돼 있어야 reconciler가 돈다(연결을 유지한 채 기다림)
    const req = request({ host: '127.0.0.1', port, path: '/stream' });
    req.on('response', (res) => res.resume());
    req.on('error', () => undefined);
    req.end();
    const deadline = Date.now() + 5_000;
    while (!output.includes('reconciler 꺼짐') && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 50));
    }
    req.destroy();
    // then
    expect(output).toContain('reconciler 꺼짐');
  });
});
