// 로컬 서버: node:http, 런타임 의존성 없음.
//   POST /events   collector 전용. 토큰 헤더 필수, 검증 후 즉시 204
//   GET  /stream   SSE. 연결 즉시 전체 뷰, 이후 바뀔 때마다 전체 뷰
//   GET  /api/state 현재 뷰(디버깅·테스트)
//   GET  /, /assets 화면 정적 파일(빌드 때 정한 목록만)
// 보안 근거: .dev-flow/design/04-data-privacy.md §4·§5
import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import {
  derive,
  emptyState,
  reduce,
  selectView,
  type Input,
  type OfficeState,
} from '../core/index.js';
import { EVENTS_PATH, LOOPBACK_HOST, TOKEN_HEADER } from '../shared/config.js';
import type { OfficeView } from '../shared/view.js';
import { writeFileAtomic } from './app-config.js';
import { Reconciler, runClaudeAgents, type RunAgents } from './reconciler.js';
import { ReorderBuffer } from './reorder.js';
import { deserialize, serialize } from './snapshot.js';
import { parseIncomingEvent } from './validate.js';

export const MAX_BODY_BYTES = 64 * 1024;
export const MAX_SSE_CLIENTS = 8;
const MAX_EVENTS_PER_SESSION_PER_SECOND = 200;
const FLUSH_INTERVAL_MS = 50;
const TICK_INTERVAL_MS = 1000;
const BROADCAST_THROTTLE_MS = 100;
const KEEPALIVE_MS = 15_000;
const SNAPSHOT_INTERVAL_MS = 5_000;
const SNAPSHOT_FILE = 'state.json';

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
};

export interface Asset {
  contentType: string;
  body: Buffer;
}

/** 요청 경로 → 파일. 파일 시스템 경로를 요청에서 만들지 않는다(경로 조작 방지). */
export type AssetMap = ReadonlyMap<string, Asset>;

export const WEB_ASSET_FILES: Readonly<Record<string, [string, string]>> = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/assets/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/assets/app.css': ['app.css', 'text/css; charset=utf-8'],
};

/** 빌드된 화면 파일을 정해진 목록대로 읽는다. 없는 파일은 건너뛴다. */
export function loadAssets(webDir: string): AssetMap {
  const map = new Map<string, Asset>();
  for (const [route, [file, contentType]] of Object.entries(WEB_ASSET_FILES)) {
    try {
      map.set(route, { contentType, body: readFileSync(join(webDir, file)) });
    } catch {
      // 화면 파일이 없으면 API만 동작한다.
    }
  }
  return map;
}

export interface ServerOptions {
  port: number;
  token: string;
  /** 스냅샷을 저장할 폴더. null이면 저장하지 않는다 */
  dataDir: string | null;
  assets?: AssetMap;
  /** null이면 reconciler를 쓰지 않는다 */
  runAgents?: RunAgents | null;
  now?: () => number;
  onLog?: (message: string) => void;
}

export interface RunningServer {
  port: number;
  url: string;
  view(): OfficeView;
  /** 테스트용: 정렬 버퍼를 바로 비우고 반영한다 */
  flushNow(): void;
  close(): Promise<void>;
}

export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const now = options.now ?? Date.now;
  const log = options.onLog ?? (() => undefined);
  const assets = options.assets ?? new Map<string, Asset>();
  const tokenBuffer = Buffer.from(options.token, 'utf8');
  const buffer = new ReorderBuffer();
  const clients = new Set<ServerResponse>();
  const rate = new Map<string, { second: number; count: number }>();

  let state: OfficeState = loadSnapshot(options.dataDir, now(), log);
  let dirty = false;
  let lastSentKey = '';
  let broadcastTimer: NodeJS.Timeout | null = null;
  let port = options.port;

  function apply(input: Input): void {
    const next = reduce(state, input, now());
    if (next !== state) {
      state = next;
      dirty = true;
      scheduleBroadcast();
    }
  }

  function currentView(): OfficeView {
    return selectView(state, now());
  }

  function scheduleBroadcast(): void {
    if (broadcastTimer) return;
    broadcastTimer = setTimeout(() => {
      broadcastTimer = null;
      broadcast();
    }, BROADCAST_THROTTLE_MS);
  }

  function broadcast(force = false): void {
    if (clients.size === 0) return;
    const view = currentView();
    const key = JSON.stringify({ ...view, generatedAt: 0 });
    if (!force && key === lastSentKey) return;
    lastSentKey = key;
    const frame = `event: view\ndata: ${JSON.stringify(view)}\n\n`;
    for (const res of clients) res.write(frame);
  }

  function flush(force = false): void {
    for (const event of buffer.flush(now(), force)) apply({ type: 'event', event });
  }

  const reconciler =
    options.runAgents === null
      ? null
      : new Reconciler({
          run: options.runAgents ?? runClaudeAgents,
          onObserve: (agents) => apply({ type: 'reconcile', agents }),
          isActive: () => clients.size > 0,
          needsAttention: () =>
            [...state.sessions.values()].some((s) => {
              const status = derive(s, now());
              return status === 'working' || status === 'needs_input' || status === 'stale';
            }),
          onDisabled: (reason) => log(`reconciler 꺼짐: ${reason}`),
        });

  const server = createServer((req, res) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    try {
      route(req, res);
    } catch {
      send(res, 500);
    }
  });

  function allowedOrigins(): string[] {
    return [`http://${LOOPBACK_HOST}:${port}`, `http://localhost:${port}`];
  }

  function route(req: IncomingMessage, res: ServerResponse): void {
    // DNS rebinding 방어: Host가 우리 주소가 아니면 거부
    const host = req.headers.host ?? '';
    if (host !== `${LOOPBACK_HOST}:${port}` && host !== `localhost:${port}`) return send(res, 403);
    // 다른 웹 페이지의 요청 거부(Origin이 있으면 같은 출처만)
    const origin = req.headers.origin;
    if (origin !== undefined && !allowedOrigins().includes(origin)) return send(res, 403);

    const path = (req.url ?? '/').split('?')[0] ?? '/';
    if (path === EVENTS_PATH) {
      if (req.method !== 'POST') return send(res, 405);
      return receiveEvent(req, res);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405);
    if (path === '/stream') return openStream(req, res);
    if (path === '/api/state') {
      return send(res, 200, JSON.stringify(currentView()), 'application/json; charset=utf-8');
    }
    const asset = assets.get(path);
    if (!asset) return send(res, 404);
    res.setHeader('Cache-Control', 'no-cache');
    return send(res, 200, asset.body, asset.contentType);
  }

  function receiveEvent(req: IncomingMessage, res: ServerResponse): void {
    const given = req.headers[TOKEN_HEADER];
    const givenBuffer = Buffer.from(typeof given === 'string' ? given : '', 'utf8');
    if (givenBuffer.length !== tokenBuffer.length || !timingSafeEqual(givenBuffer, tokenBuffer)) {
      req.resume();
      return send(res, 401);
    }
    if (!(req.headers['content-type'] ?? '').startsWith('application/json')) {
      req.resume();
      return send(res, 415);
    }
    const declared = Number(req.headers['content-length'] ?? 0);
    if (declared > MAX_BODY_BYTES) {
      req.resume();
      return send(res, 413);
    }
    const chunks: Buffer[] = [];
    let size = 0;
    let rejected = false;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        if (!rejected) send(res, 413);
        rejected = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (rejected) return;
      let event;
      try {
        event = parseIncomingEvent(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        event = null;
      }
      if (!event) return send(res, 400);
      // 응답을 먼저 보낸다. 상태 반영은 정렬 버퍼를 거쳐 뒤에서 한다.
      send(res, 204);
      if (!withinRate(event.sessionId)) return;
      buffer.push(event, now());
    });
  }

  function withinRate(sessionId: string): boolean {
    const second = Math.floor(now() / 1000);
    const entry = rate.get(sessionId);
    if (!entry || entry.second !== second) {
      if (rate.size > 1000) rate.clear();
      rate.set(sessionId, { second, count: 1 });
      return true;
    }
    entry.count += 1;
    return entry.count <= MAX_EVENTS_PER_SESSION_PER_SECOND;
  }

  function openStream(req: IncomingMessage, res: ServerResponse): void {
    if (clients.size >= MAX_SSE_CLIENTS) return send(res, 503);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.write('retry: 2000\n\n');
    res.write(`event: view\ndata: ${JSON.stringify(currentView())}\n\n`);
    clients.add(res);
    reconciler?.poke();
    req.on('close', () => clients.delete(res));
  }

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    // 127.0.0.1에만 바인딩. 포트가 쓰이고 있으면 다른 포트로 몰래 바꾸지 않고 실패한다.
    server.listen(options.port, LOOPBACK_HOST, () => {
      server.off('error', reject);
      resolve();
    });
  });
  port = (server.address() as AddressInfo).port;

  const timers = [
    setInterval(() => flush(), FLUSH_INTERVAL_MS),
    setInterval(() => {
      apply({ type: 'tick' });
      broadcast();
    }, TICK_INTERVAL_MS),
    setInterval(() => {
      for (const res of clients) res.write(': keepalive\n\n');
    }, KEEPALIVE_MS),
    setInterval(() => saveSnapshot(), SNAPSHOT_INTERVAL_MS),
  ];
  reconciler?.start();

  function saveSnapshot(): void {
    if (!dirty || !options.dataDir) return;
    try {
      writeFileAtomic(join(options.dataDir, SNAPSHOT_FILE), serialize(state, now()));
      dirty = false;
    } catch {
      log('스냅샷 저장 실패');
    }
  }

  return {
    port,
    url: `http://${LOOPBACK_HOST}:${port}/`,
    view: currentView,
    flushNow: () => flush(true),
    close: async () => {
      for (const timer of timers) clearInterval(timer);
      if (broadcastTimer) clearTimeout(broadcastTimer);
      reconciler?.stop();
      flush(true);
      saveSnapshot();
      for (const res of clients) res.end();
      clients.clear();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function loadSnapshot(dir: string | null, now: number, log: (m: string) => void): OfficeState {
  if (!dir) return emptyState();
  let text: string;
  try {
    text = readFileSync(join(dir, SNAPSHOT_FILE), 'utf8');
  } catch {
    return emptyState();
  }
  const restored = deserialize(text, now);
  if (!restored) {
    log('스냅샷이 오래됐거나 형식이 달라 빈 상태로 시작합니다');
    return emptyState();
  }
  return reduce(restored, { type: 'restored' }, now);
}

function send(
  res: ServerResponse,
  status: number,
  body?: string | Buffer,
  contentType = 'text/plain; charset=utf-8',
): void {
  if (res.headersSent) return;
  res.statusCode = status;
  if (body === undefined) {
    res.end();
    return;
  }
  res.setHeader('Content-Type', contentType);
  res.end(body);
}
