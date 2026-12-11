// core 테스트용 이벤트 생성 도우미. 필요한 필드만 바꿔 쓴다(테스트 fixture 함수).
import { derive } from '../../src/core/derive.js';
import type { SessionFacts } from '../../src/core/facts.js';
import { emptyState, reduce, type Input, type OfficeState } from '../../src/core/reduce.js';
import type { HookEventName, SanitizedEvent } from '../../src/shared/event.js';
import type { SessionStatus } from '../../src/shared/view.js';

export const T0 = 1_800_000_000_000;

export function ev(event: HookEventName, overrides: Partial<SanitizedEvent> = {}): SanitizedEvent {
  return { v: 1, at: T0, socket: null, sessionId: 's1', event, promptId: 'p1', ...overrides };
}

export function tool(name: string, target = '', inputHash = `${name}-hash`) {
  return { name, target, inputHash };
}

/** 이벤트를 순서대로 넣는다. 각 이벤트의 at을 now로 쓴다. */
export function run(
  events: readonly SanitizedEvent[],
  state: OfficeState = emptyState(),
): OfficeState {
  return events.reduce<OfficeState>((s, e) => reduce(s, { type: 'event', event: e }, e.at), state);
}

export function apply(state: OfficeState, input: Input, now: number): OfficeState {
  return reduce(state, input, now);
}

export function session(state: OfficeState, id = 's1'): SessionFacts {
  const facts = state.sessions.get(id);
  if (!facts) throw new Error(`세션 ${id} 없음`);
  return facts;
}

export function status(state: OfficeState, now: number, id = 's1'): SessionStatus {
  return derive(session(state, id), now);
}
