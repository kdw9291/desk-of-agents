// 시나리오 fixture 실행기.
// fixture는 JSONL이고 줄마다 셋 중 하나다(t는 시나리오 시작 기준 ms).
//   {"t":0, "socket":"...", "hook":{원본 hook JSON}}       ← collector가 받는 것과 같은 모양
//   {"t":5000, "reconcile":[AgentObservation...]}          ← claude agents --json 관찰
//   {"t":6000, "expect":{"세션id":"상태"}, "messages":[{...부분 일치}], "names":{"세션id":"이름"}}
// hook 줄은 실제 collector와 같은 sanitize를 거쳐 reducer로 들어간다(shared + core 파이프라인 전체).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { derive, emptyState, reduce, selectView, type OfficeState } from '../../src/core/index.js';
import type { AgentObservation } from '../../src/core/reconcile.js';
import { sanitize } from '../../src/shared/sanitize.js';

export const BASE_TIME = 1_800_000_000_000;

interface HookLine {
  t: number;
  socket?: string;
  hook: unknown;
}
interface ReconcileLine {
  t: number;
  reconcile: AgentObservation[];
}
interface ExpectLine {
  t: number;
  expect?: Record<string, string>;
  messages?: Record<string, unknown>[];
  names?: Record<string, string>;
  note?: string;
}
type Line = HookLine | ReconcileLine | ExpectLine;

const hash = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 16);

export function loadFixture(path: URL): Line[] {
  return readFileSync(path, 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('//'))
    .map((l) => JSON.parse(l) as Line);
}

/** fixture를 시간 순으로 흘리며 expect 줄마다 상태를 확인한다. 1초 tick도 함께 흘린다. */
export function runFixture(lines: readonly Line[]): OfficeState {
  let state = emptyState();
  let clock = BASE_TIME;
  const advance = (to: number): void => {
    // 실제 서버처럼 1초마다 tick(시간 의존 정리)을 넣는다.
    for (let t = clock + 1000; t < to; t += 1000) state = reduce(state, { type: 'tick' }, t);
    clock = Math.max(clock, to);
  };

  for (const [index, line] of lines.entries()) {
    const now = BASE_TIME + line.t;
    advance(now);
    if ('hook' in line) {
      const event = sanitize(line.hook, { now, socket: line.socket, hash });
      if (!event) throw new Error(`${index + 1}번째 줄: sanitize 결과 없음`);
      state = reduce(state, { type: 'event', event }, now);
    } else if ('reconcile' in line) {
      state = reduce(state, { type: 'reconcile', agents: line.reconcile }, now);
    } else {
      checkExpectations(state, line, now, index + 1);
    }
  }
  return state;
}

function checkExpectations(
  state: OfficeState,
  line: ExpectLine,
  now: number,
  lineNo: number,
): void {
  const where = `${lineNo}번째 줄(t=${line.t}${line.note ? `, ${line.note}` : ''})`;
  for (const [id, expected] of Object.entries(line.expect ?? {})) {
    const facts = state.sessions.get(id);
    expect(facts, `${where}: 세션 ${id} 없음`).toBeDefined();
    if (facts) expect(derive(facts, now), `${where}: 세션 ${id} 상태`).toBe(expected);
  }
  const view = selectView(state, now);
  for (const [id, name] of Object.entries(line.names ?? {})) {
    expect(view.sessions.find((s) => s.id === id)?.name, `${where}: 세션 ${id} 이름`).toBe(name);
  }
  if (line.messages) {
    expect(view.messages, `${where}: 메시지`).toHaveLength(line.messages.length);
    line.messages.forEach((m, i) =>
      expect(view.messages[i], `${where}: 메시지 ${i}`).toMatchObject(m),
    );
  }
}
