// collector: Claude Code가 hook 이벤트마다 async command hook으로 실행한다.
// stdin(원본 JSON) → sanitize → 127.0.0.1 로컬 서버로 POST.
//
// 절대 규칙(04-data-privacy.md §5.3): async hook의 출력은 다음 턴에 Claude에게 전달된다.
// 그래서 stdout·stderr에 아무것도 쓰지 않고, 어떤 경우에도 종료 코드 0으로 끝난다.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  APP_DIR_NAME,
  CONFIG_FILE,
  EVENTS_PATH,
  HOME_ENV,
  LOOPBACK_HOST,
  TOKEN_HEADER,
  parseConfig,
  type AppConfig,
} from '../shared/config.js';
import { sanitize } from '../shared/sanitize.js';

const MAX_STDIN_BYTES = 16 * 1024 * 1024;
const POST_TIMEOUT_MS = 1000;
/** 무슨 일이 있어도 이 시간 안에 끝낸다(프로세스가 쌓이지 않게) */
const HARD_EXIT_MS = 3000;

function hash(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
}

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    process.stdin.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_STDIN_BYTES) chunks.push(chunk);
    });
    process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    process.stdin.on('error', () => resolve(''));
  });
}

function readConfig(): AppConfig | null {
  try {
    const dir = process.env[HOME_ENV] || join(homedir(), APP_DIR_NAME);
    return parseConfig(JSON.parse(readFileSync(join(dir, CONFIG_FILE), 'utf8')));
  } catch {
    return null;
  }
}

function post(config: AppConfig, body: string): Promise<void> {
  return new Promise((resolve) => {
    const req = request(
      {
        host: LOOPBACK_HOST,
        port: config.port,
        path: EVENTS_PATH,
        method: 'POST',
        timeout: POST_TIMEOUT_MS,
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(body),
          [TOKEN_HEADER]: config.token,
        },
      },
      (res) => {
        res.resume();
        res.on('end', resolve);
        res.on('error', () => resolve());
      },
    );
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve());
    req.end(body);
  });
}

async function main(): Promise<void> {
  const receivedAt = Date.now();
  const input = (await readStdin()).replace(/^\uFEFF/, '');
  const event = sanitize(JSON.parse(input), {
    now: receivedAt,
    socket: process.env['CLAUDE_CODE_MESSAGING_SOCKET'],
    pid: process.env['CLAUDE_PID'],
    entrypoint: process.env['CLAUDE_CODE_ENTRYPOINT'],
    hash,
  });
  if (!event) return;
  const config = readConfig();
  if (!config) return;
  await post(config, JSON.stringify(event));
}

process.exitCode = 0;
process.on('uncaughtException', () => process.exit(0));
process.on('unhandledRejection', () => process.exit(0));
setTimeout(() => process.exit(0), HARD_EXIT_MS).unref();
main().catch(() => undefined);
