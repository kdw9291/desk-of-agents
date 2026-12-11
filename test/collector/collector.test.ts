import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { HOME_ENV, TOKEN_HEADER } from '../../src/shared/config.js';

// 빌드된 단일 파일을 실제 hook처럼 실행한다(npm test가 먼저 빌드한다).
const COLLECTOR = fileURLToPath(new URL('../../dist/collector.mjs', import.meta.url));
const TOKEN = 'test-token-0123456789abcdef';

interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
  ms: number;
}

function runCollector(stdin: string, env: Record<string, string>): Promise<RunResult> {
  return new Promise((resolve) => {
    const started = performance.now();
    const child = spawn(process.execPath, [COLLECTOR], {
      env: { PATH: process.env['PATH'] ?? '', ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c: Buffer) => (stdout += c.toString()));
    child.stderr.on('data', (c: Buffer) => (stderr += c.toString()));
    child.on('close', (code) => resolve({ code, stdout, stderr, ms: performance.now() - started }));
    child.stdin.end(stdin);
  });
}

interface Received {
  url: string | undefined;
  headers: IncomingHttpHeaders;
  body: string;
}

let server: Server;
let port: number;
let received: Received[] = [];
let home: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (c: Buffer) => (body += c.toString()));
    req.on('end', () => {
      received.push({ url: req.url, headers: req.headers, body });
      res.statusCode = 204;
      res.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
  home = mkdtempSync(join(tmpdir(), 'doa-collector-'));
});

afterAll(() => {
  server.close();
  rmSync(home, { recursive: true, force: true });
});

afterEach(() => {
  received = [];
});

function writeConfig(config: unknown): void {
  writeFileSync(join(home, 'config.json'), JSON.stringify(config), 'utf8');
}

const stopEvent = JSON.stringify({
  session_id: 's1',
  hook_event_name: 'Stop',
  transcript_path: 'C:\\secret\\t.jsonl',
  last_assistant_message: '비밀 답변',
  background_tasks: [],
});

describe('collector', () => {
  it('정리한 이벤트를 토큰 헤더와 함께 127.0.0.1 /events로 보내고 아무것도 출력하지 않는다', async () => {
    // given
    writeConfig({ port, token: TOKEN });
    // when
    const result = await runCollector(`\uFEFF${stopEvent}`, {
      [HOME_ENV]: home,
      CLAUDE_CODE_MESSAGING_SOCKET: '\\\\.\\pipe\\LOCAL\\cc-msg-x',
      CLAUDE_CODE_MESSAGING_TOKEN: 'never-send-this',
    });
    // then
    expect(result).toMatchObject({ code: 0, stdout: '', stderr: '' });
    expect(received).toHaveLength(1);
    const [req] = received;
    expect(req?.url).toBe('/events');
    expect(req?.headers[TOKEN_HEADER]).toBe(TOKEN);
    const body = JSON.parse(req?.body ?? '{}') as Record<string, unknown>;
    expect(body).toMatchObject({
      v: 1,
      sessionId: 's1',
      event: 'Stop',
      socket: '\\\\.\\pipe\\LOCAL\\cc-msg-x',
    });
    expect(typeof body['at']).toBe('number');
    for (const word of ['비밀', 'secret', 'never-send-this']) expect(req?.body).not.toContain(word);
  });

  it('해시는 SHA-256 앞 16자(16진수)다', async () => {
    // given
    writeConfig({ port, token: TOKEN });
    const input = JSON.stringify({
      session_id: 's1',
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      tool_input: { command: 'ls' },
    });
    // when
    await runCollector(input, { [HOME_ENV]: home });
    // then
    const body = JSON.parse(received[0]?.body ?? '{}') as { tool: { inputHash: string } };
    expect(body.tool.inputHash).toMatch(/^[0-9a-f]{16}$/);
  });

  it.each([
    ['서버가 꺼져 있음', () => writeConfig({ port: 1025, token: TOKEN }), stopEvent],
    ['잘못된 JSON', () => writeConfig({ port, token: TOKEN }), '{not json'],
    ['빈 입력', () => writeConfig({ port, token: TOKEN }), ''],
    ['설정 파일 형식 오류', () => writeFileSync(join(home, 'config.json'), '{', 'utf8'), stopEvent],
    ['토큰 없는 설정', () => writeConfig({ port }), stopEvent],
    [
      '모르는 이벤트',
      () => writeConfig({ port, token: TOKEN }),
      '{"session_id":"s","hook_event_name":"X"}',
    ],
  ])('%s 이면 조용히 종료 코드 0으로 끝난다', async (_name, setup, stdin) => {
    // given
    setup();
    // when
    const result = await runCollector(stdin, { [HOME_ENV]: home });
    // then
    expect(result).toMatchObject({ code: 0, stdout: '', stderr: '' });
    expect(result.ms).toBeLessThan(3000);
  });

  it('설정 폴더가 없어도 조용히 끝난다', async () => {
    // when
    const result = await runCollector(stopEvent, { [HOME_ENV]: join(home, 'missing') });
    // then
    expect(result).toMatchObject({ code: 0, stdout: '', stderr: '' });
    expect(received).toHaveLength(0);
  });
});
