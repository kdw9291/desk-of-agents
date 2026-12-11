// collector와 서버가 공유하는 설정 계약.
// 근거: .dev-flow/design/04-data-privacy.md §3·§4

/** 앱 폴더 위치를 바꾸는 환경 변수(테스트·여러 설치용). 없으면 ~/.desk-of-agents */
export const HOME_ENV = 'DESK_OF_AGENTS_HOME';
export const APP_DIR_NAME = '.desk-of-agents';
export const CONFIG_FILE = 'config.json';

/** collector 인증 헤더(소문자: node:http가 헤더 이름을 소문자로 준다) */
export const TOKEN_HEADER = 'x-desk-of-agents-token';
export const EVENTS_PATH = '/events';
/** 화면 → 서버: 세션 창 열기 */
export const OPEN_PATH = '/api/open';
/** 화면이 열기 요청에 붙이는 토큰을 받아 가는 주소 */
export const PAGE_TOKEN_PATH = '/api/page-token';
/** 서버 실행마다 새로 만드는 화면용 토큰 헤더(hook 토큰과 별개) */
export const PAGE_TOKEN_HEADER = 'x-desk-of-agents-page';
export const LOOPBACK_HOST = '127.0.0.1';

export interface AppConfig {
  port: number;
  token: string;
}

const MIN_TOKEN_LENGTH = 16;

export function isValidPort(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 1024 && (value as number) <= 65535;
}

/** config.json 내용 검증. 형식이 다르면 null. */
export function parseConfig(value: unknown): AppConfig | null {
  if (typeof value !== 'object' || value === null) return null;
  const port = Object.hasOwn(value, 'port') ? (value as { port: unknown }).port : undefined;
  const token = Object.hasOwn(value, 'token') ? (value as { token: unknown }).token : undefined;
  if (!isValidPort(port) || typeof token !== 'string' || token.length < MIN_TOKEN_LENGTH) {
    return null;
  }
  return { port, token };
}
