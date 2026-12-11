// 앱 폴더(~/.desk-of-agents)와 config.json(포트, 접근 토큰) 관리.
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  APP_DIR_NAME,
  CONFIG_FILE,
  HOME_ENV,
  isValidPort,
  parseConfig,
  type AppConfig,
} from '../shared/config.js';

export const DEFAULT_PORT = 47821;

export function appDir(env: NodeJS.ProcessEnv = process.env): string {
  return env[HOME_ENV] || join(homedir(), APP_DIR_NAME);
}

/** 원자적 쓰기: 임시 파일에 쓴 뒤 이름을 바꾼다. 토큰이 든 파일은 소유자만 읽게 한다(0600). */
export function writeFileAtomic(path: string, content: string): void {
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, content, { encoding: 'utf8', mode: 0o600 });
  renameSync(temp, path);
}

/**
 * config.json을 읽고, 없거나 깨졌으면 새 토큰으로 만든다.
 * 포트를 인자로 주면 그 값으로 저장한다(collector가 같은 포트로 보내도록).
 */
export function loadOrCreateConfig(dir: string, port?: number): AppConfig {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, CONFIG_FILE);
  let config: AppConfig | null;
  try {
    config = parseConfig(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    config = null;
  }
  const wanted = port !== undefined && isValidPort(port) ? port : undefined;
  if (config && (wanted === undefined || wanted === config.port)) return config;
  const next: AppConfig = {
    port: wanted ?? config?.port ?? DEFAULT_PORT,
    token: config?.token ?? randomBytes(32).toString('hex'),
  };
  writeFileAtomic(path, `${JSON.stringify(next, null, 2)}\n`);
  return next;
}
