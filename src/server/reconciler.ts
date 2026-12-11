// `claude agents --json`을 주기적으로 실행해 hook의 빈틈을 보정할 관찰 결과를 만든다.
// 근거: 01-architecture.md §2.5, 04-data-privacy.md §5.2(명령 주입)
//  - 인자는 코드 상수뿐이고 이벤트 데이터는 절대 들어가지 않는다.
//  - execFile + 인자 배열(shell 없음). 출력은 크기 제한 1MB, 타임아웃 5초, JSON 스키마 검증.
import { execFile } from 'node:child_process';
import type { AgentObservation } from '../core/index.js';
import { parsePid } from '../shared/origin.js';
import { preview } from '../shared/text.js';

export const AGENTS_COMMAND = 'claude';
// --all(끝난 백그라운드 세션 포함)은 쓰지 않는다. 목록에서 사라짐 = 종료 판정이 흐려진다.
export const AGENTS_ARGS: readonly string[] = ['agents', '--json'];
export const FAST_INTERVAL_MS = 10_000;
export const SLOW_INTERVAL_MS = 60_000;
const TIMEOUT_MS = 5_000;
const MAX_OUTPUT_BYTES = 1024 * 1024;
const MAX_AGENTS = 200;

export type RunAgents = () => Promise<string>;

function run(command: string, shell: boolean): Promise<string> {
  // 셸로 실행할 때는 명령 한 줄로 넘긴다. 인자 배열을 셸과 함께 넘기면 Node 24가
  // DEP0190 경고를 출력한다. 명령과 인자는 모두 코드 상수라 셸 해석 위험이 없다.
  const file = shell ? [command, ...AGENTS_ARGS].join(' ') : command;
  const args = shell ? [] : [...AGENTS_ARGS];
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { timeout: TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES, windowsHide: true, shell },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });
}

/**
 * 실제 실행기: execFile, 셸 없음. 네이티브 설치(claude.exe)는 이것으로 충분하다.
 * Windows에서 npm 설치(claude.cmd)면 Node가 셸 없이 .cmd를 실행하지 않으므로(ENOENT/EINVAL)
 * 그때만 셸로 다시 시도한다. 명령과 인자가 모두 코드 상수라 셸 해석 위험이 없다.
 */
export const runClaudeAgents: RunAgents = async () => {
  try {
    return await run(AGENTS_COMMAND, false);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (process.platform !== 'win32' || (code !== 'ENOENT' && code !== 'EINVAL')) throw error;
    try {
      return await run(`${AGENTS_COMMAND}.cmd`, true);
    } catch (fallbackError) {
      // 타임아웃은 일시적 실패로 넘기고, 그 밖에는 "실행할 수 없음"(원래 오류)으로 본다.
      if ((fallbackError as { killed?: boolean }).killed) throw fallbackError;
      throw error;
    }
  }
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const STATUSES = new Set(['busy', 'idle', 'waiting']);
const BACKGROUND_STATES = new Set(['working', 'done']);

/** agents --json 출력 → 관찰 목록. 형식이 다르면 예외. */
export function parseAgents(stdout: string): AgentObservation[] {
  const data = JSON.parse(stdout.replace(/^\uFEFF/, '')) as unknown;
  if (!Array.isArray(data)) throw new Error('agents 출력이 배열이 아닙니다.');
  const result: AgentObservation[] = [];
  for (const item of data.slice(0, MAX_AGENTS)) {
    if (!isRecord(item) || typeof item['sessionId'] !== 'string' || !item['sessionId']) continue;
    const status = item['status'];
    const state = item['state'];
    result.push({
      sessionId: preview(item['sessionId'], 128),
      name: typeof item['name'] === 'string' && item['name'] ? preview(item['name']) : null,
      cwd: typeof item['cwd'] === 'string' && item['cwd'] ? preview(item['cwd'], 512) : null,
      status:
        typeof status === 'string' && STATUSES.has(status)
          ? (status as AgentObservation['status'])
          : null,
      pid: parsePid(item['pid']) ?? null,
      backgroundState:
        typeof state === 'string' && BACKGROUND_STATES.has(state)
          ? (state as AgentObservation['backgroundState'])
          : null,
    });
  }
  return result;
}

export interface ReconcilerOptions {
  run: RunAgents;
  onObserve: (agents: AgentObservation[]) => void;
  /** 보정할 거리가 있으면 true(짧은 주기) */
  needsAttention: () => boolean;
  /** 화면을 보는 브라우저가 있으면 true. 없으면 쉰다 */
  isActive: () => boolean;
  onDisabled?: (reason: string) => void;
}

/**
 * 적응형 주기 실행기. 보정할 거리가 있으면 10초, 없으면 60초.
 * claude CLI가 없으면(ENOENT) 스스로 꺼지고 타임아웃 기반 stale 처리만 남는다.
 */
export class Reconciler {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private stopped = false;
  private lastRunAt = 0;
  disabledReason: string | null = null;

  constructor(private readonly options: ReconcilerOptions) {}

  start(): void {
    this.schedule(0);
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** 지금 바로 한 번 실행한다(브라우저가 처음 연결됐을 때 등). */
  poke(): void {
    if (Date.now() - this.lastRunAt > 2_000) this.schedule(0);
  }

  async runOnce(): Promise<void> {
    if (this.running || this.disabledReason) return;
    this.running = true;
    this.lastRunAt = Date.now();
    try {
      this.options.onObserve(parseAgents(await this.options.run()));
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT' || code === 'EACCES')
        this.disable(`claude CLI를 실행할 수 없음(${code})`);
      // 그 밖의 일시적 실패(타임아웃, 형식 오류)는 다음 주기에 다시 시도한다.
    } finally {
      this.running = false;
    }
  }

  private disable(reason: string): void {
    this.disabledReason = reason;
    this.options.onDisabled?.(reason);
    this.stop();
  }

  private schedule(delay: number): void {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void (async () => {
        if (this.options.isActive()) await this.runOnce();
        const next = this.options.needsAttention() ? FAST_INTERVAL_MS : SLOW_INTERVAL_MS;
        this.schedule(next);
      })();
    }, delay);
    this.timer.unref();
  }
}
