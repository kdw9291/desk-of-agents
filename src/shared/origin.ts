// 세션이 어디서 떴는지(프로세스 번호·실행 위치) 값 검증. collector와 서버가 같은 규칙을 쓴다.
// 근거: .dev-flow/research/05-open-session.md §1 (CLAUDE_PID, CLAUDE_CODE_ENTRYPOINT)

/** 알려진 실행 위치. 그 밖의 값도 형식만 맞으면 받되, 열기 동작은 알려진 값에만 붙는다 */
export const ENTRYPOINT_DESKTOP = 'claude-desktop';
export const ENTRYPOINT_CLI = 'cli';
export const ENTRYPOINT_PRINT = 'sdk-cli';

const ENTRYPOINT_PATTERN = /^[a-z0-9-]{1,32}$/;
const MAX_PID = 0x7fffffff;

/** 양의 정수 pid만 받는다. 문자열(환경 변수)이면 숫자만으로 된 것만 */
export function parsePid(value: unknown): number | undefined {
  let n: number;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && /^[0-9]{1,10}$/.test(value)) n = Number(value);
  else return undefined;
  return Number.isInteger(n) && n > 0 && n <= MAX_PID ? n : undefined;
}

export function parseEntrypoint(value: unknown): string | undefined {
  return typeof value === 'string' && ENTRYPOINT_PATTERN.test(value) ? value : undefined;
}
