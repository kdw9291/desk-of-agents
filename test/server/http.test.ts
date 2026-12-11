// 서버 통합 테스트: 임의 포트로 띄워 실제 HTTP로 확인한다.
import { request, type IncomingHttpHeaders } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startServer, type RunningServer } from '../../src/server/index.js';
import { MAX_BODY_BYTES, MAX_SSE_CLIENTS, SECURITY_HEADERS } from '../../src/server/server.js';
import { TOKEN_HEADER } from '../../src/shared/config.js';
import type { SanitizedEvent } from '../../src/shared/event.js';

const TOKEN = 'test-token-0123456789abcdef0123456789';

interface Response {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}

function http(
  server: RunningServer,
  method: string,
  path: string,
  options: { headers?: Record<string, string>; body?: string } = {},
): Promise<Response> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port: server.port,
        method,
        path,
        headers: { host: `127.0.0.1:${server.port}`, ...options.headers },
      },
      (res) => {
        let body = '';
        res.on('data', (c: Buffer) => (body += c.toString()));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
      },
    );
    req.on('error', reject);
    req.end(options.body);
  });
}

function event(overrides: Partial<SanitizedEvent> = {}): SanitizedEvent {
  return {
    v: 1,
    at: Date.now(),
    socket: null,
    sessionId: 's1',
    event: 'UserPromptSubmit',
    promptId: 'p1',
    sessionTitle: 'lab',
    ...overrides,
  };
}

function postEvent(server: RunningServer, body: unknown, headers: Record<string, string> = {}) {
  return http(server, 'POST', '/events', {
    headers: { 'content-type': 'application/json', [TOKEN_HEADER]: TOKEN, ...headers },
    body: JSON.stringify(body),
  });
}

let server: RunningServer;
let dataDir: string;

beforeEach(async () => {
  dataDir = mkdtempSync(join(tmpdir(), 'doa-server-'));
  const assets = new Map([
    ['/', { contentType: 'text/html; charset=utf-8', body: Buffer.from('<p>hi</p>') }],
  ]);
  server = await startServer({ port: 0, token: TOKEN, dataDir, assets, runAgents: null });
});

afterEach(async () => {
  await server.close();
  rmSync(dataDir, { recursive: true, force: true });
});

describe('POST /events', () => {
  it('토큰이 맞으면 204로 바로 응답하고 상태에 반영한다', async () => {
    // when
    const res = await postEvent(server, event());
    server.flushNow();
    // then
    expect(res.status).toBe(204);
    expect(res.body).toBe('');
    expect(server.view().sessions).toMatchObject([{ id: 's1', name: 'lab', status: 'working' }]);
  });

  it.each([
    ['토큰 없음', {}],
    ['토큰 틀림', { [TOKEN_HEADER]: 'wrong' }],
    ['길이가 같은 틀린 토큰', { [TOKEN_HEADER]: TOKEN.replace('t', 'x') }],
  ])('%s 이면 401', async (_name, headers) => {
    // when
    const res = await http(server, 'POST', '/events', {
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(event()),
    });
    // then
    expect(res.status).toBe(401);
    expect(server.view().sessions).toHaveLength(0);
  });

  it('형식이 틀리면 400', async () => {
    // then
    expect((await postEvent(server, { v: 1 })).status).toBe(400);
    expect(
      (
        await http(server, 'POST', '/events', {
          headers: { 'content-type': 'application/json', [TOKEN_HEADER]: TOKEN },
          body: '{bad',
        })
      ).status,
    ).toBe(400);
  });

  it('64KB를 넘으면 413', async () => {
    // when
    const res = await postEvent(server, { ...event(), padding: 'x'.repeat(MAX_BODY_BYTES) });
    // then
    expect(res.status).toBe(413);
  });

  it('JSON이 아니면 415(단순 폼 전송 차단)', async () => {
    // when
    const res = await postEvent(server, event(), { 'content-type': 'text/plain' });
    // then
    expect(res.status).toBe(415);
  });

  it('GET이면 405', async () => {
    // then
    expect((await http(server, 'GET', '/events')).status).toBe(405);
  });
});

describe('출처 검사', () => {
  it.each([
    ['DNS rebinding(다른 Host)', { host: 'evil.example:80' }],
    ['다른 포트의 Host', { host: '127.0.0.1:1' }],
    ['다른 Origin', { origin: 'http://evil.example' }],
  ])('%s 는 403', async (_name, headers) => {
    // when
    const res = await http(server, 'GET', '/api/state', { headers });
    // then
    expect(res.status).toBe(403);
  });

  it('같은 출처 Origin과 localhost Host는 허용한다', async () => {
    // when
    const res = await http(server, 'GET', '/api/state', {
      headers: { host: `localhost:${server.port}`, origin: `http://localhost:${server.port}` },
    });
    // then
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('preflight(OPTIONS)에 CORS 허용 헤더를 주지 않는다', async () => {
    // when
    const res = await http(server, 'OPTIONS', '/events', {
      headers: {
        origin: `http://127.0.0.1:${server.port}`,
        'access-control-request-headers': TOKEN_HEADER,
      },
    });
    // then
    expect(res.status).toBe(405);
    expect(res.headers['access-control-allow-headers']).toBeUndefined();
  });
});

describe('GET', () => {
  it('모든 응답에 CSP 등 보안 헤더가 있다', async () => {
    // when
    const res = await http(server, 'GET', '/');
    // then
    expect(res.status).toBe(200);
    for (const name of Object.keys(SECURITY_HEADERS)) {
      expect(res.headers[name.toLowerCase()]).toBe(SECURITY_HEADERS[name]);
    }
  });

  it.each([
    '/../package.json',
    '/assets/../../package.json',
    '/%2e%2e/package.json',
    '/index.html',
    '/nope',
  ])('목록에 없는 경로 %s 는 404', async (path) => {
    // then
    expect((await http(server, 'GET', path)).status).toBe(404);
  });

  it('/api/state는 뷰 모델 JSON', async () => {
    // when
    const res = await http(server, 'GET', '/api/state');
    // then
    expect(res.headers['content-type']).toContain('application/json');
    expect(JSON.parse(res.body)).toMatchObject({ sessions: [], messages: [] });
  });
});

describe('GET /stream (SSE)', () => {
  function openStream(): Promise<{
    frames: string[];
    close: () => void;
    waitFor: (n: number) => Promise<void>;
  }> {
    return new Promise((resolve, reject) => {
      const frames: string[] = [];
      let buffer = '';
      const waiters: [number, () => void][] = [];
      const req = request(
        {
          host: '127.0.0.1',
          port: server.port,
          path: '/stream',
          headers: { host: `127.0.0.1:${server.port}` },
        },
        (res) => {
          res.on('data', (c: Buffer) => {
            buffer += c.toString();
            let index;
            while ((index = buffer.indexOf('\n\n')) >= 0) {
              const frame = buffer.slice(0, index);
              buffer = buffer.slice(index + 2);
              if (frame.startsWith('event: view')) frames.push(frame.split('data: ')[1] ?? '');
              for (const [n, done] of waiters) if (frames.length >= n) done();
            }
          });
          resolve({
            frames,
            close: () => req.destroy(),
            waitFor: (n) =>
              new Promise((done) => (frames.length >= n ? done() : waiters.push([n, done]))),
          });
        },
      );
      req.on('error', reject);
      req.end();
    });
  }

  it('연결하면 전체 뷰를 받고, 이벤트가 반영되면 새 뷰를 받는다', async () => {
    // given
    const stream = await openStream();
    await stream.waitFor(1);
    // when
    await postEvent(server, event());
    server.flushNow();
    await stream.waitFor(2);
    // then
    expect(JSON.parse(stream.frames[0] ?? '{}')).toMatchObject({ sessions: [] });
    expect(JSON.parse(stream.frames[1] ?? '{}')).toMatchObject({ sessions: [{ id: 's1' }] });
    stream.close();
  });

  it(`동시 연결은 ${MAX_SSE_CLIENTS}개까지`, async () => {
    // given
    const streams = await Promise.all(Array.from({ length: MAX_SSE_CLIENTS }, openStream));
    // when
    const res = await http(server, 'GET', '/stream');
    // then
    expect(res.status).toBe(503);
    for (const s of streams) s.close();
  });
});

describe('스냅샷', () => {
  it('종료 시 저장하고 다시 켜면 stale로 복원한다', async () => {
    // given
    await postEvent(server, event());
    server.flushNow();
    await server.close();
    // when
    server = await startServer({ port: 0, token: TOKEN, dataDir, runAgents: null });
    // then
    expect(server.view().sessions).toMatchObject([{ id: 's1', status: 'stale' }]);
    expect(readFileSync(join(dataDir, 'state.json'), 'utf8')).not.toContain(TOKEN);
  });

  it('깨진 스냅샷이면 빈 상태로 시작한다', async () => {
    // given
    await server.close();
    writeFileSync(join(dataDir, 'state.json'), '{broken', 'utf8');
    // when
    server = await startServer({ port: 0, token: TOKEN, dataDir, runAgents: null });
    // then
    expect(server.view().sessions).toEqual([]);
  });
});

describe('바인딩', () => {
  it('포트가 이미 쓰이고 있으면 다른 포트로 바꾸지 않고 실패한다', async () => {
    // then
    await expect(
      startServer({ port: server.port, token: TOKEN, dataDir: null, runAgents: null }),
    ).rejects.toThrow();
  });

  it('127.0.0.1에만 바인딩한다', () => {
    // then
    expect(server.url).toBe(`http://127.0.0.1:${server.port}/`);
  });
});
