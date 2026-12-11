import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  emptyState,
  ENDED_HOLD_NO_OPEN_MS,
  reduce,
  selectView,
  type OfficeState,
} from '../../src/core/index.js';
import { demoScenario, demoSessionId, ROUND_MS } from '../../src/demo/scenario.js';
import { sanitize } from '../../src/shared/sanitize.js';
import type { OfficeView, SessionStatus } from '../../src/shared/view.js';

const BASE = 1_800_000_000_000;
const hash = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 16);

/** 시나리오를 실제 파이프라인(sanitize → reduce)으로 흘려 until 시점의 화면 뷰를 얻는다 */
function viewAt(until: number): OfficeView {
  let state: OfficeState = emptyState();
  let clock = BASE;
  for (const step of demoScenario(0)) {
    if (step.at > until) break;
    const now = BASE + step.at;
    for (let t = clock + 1000; t < now; t += 1000) state = reduce(state, { type: 'tick' }, t);
    clock = Math.max(clock, now);
    const event = sanitize(step.hook, { now, socket: step.socket, hash });
    expect(event, JSON.stringify(step.hook)).not.toBeNull();
    if (event) state = reduce(state, { type: 'event', event }, now);
  }
  for (let t = clock + 1000; t <= BASE + until; t += 1000)
    state = reduce(state, { type: 'tick' }, t);
  // 데모 서버는 열기가 꺼져 있어 종료 책상을 짧게 둔다
  return selectView(state, BASE + until, ENDED_HOLD_NO_OPEN_MS);
}

function statuses(view: OfficeView): Record<string, SessionStatus> {
  return Object.fromEntries(view.sessions.map((s) => [s.name, s.status]));
}

describe('데모 시나리오', () => {
  it('초반에 작업 중·입력 필요·실패·대기와 서브에이전트가 함께 보인다', () => {
    // when
    const view = viewAt(5000);
    // then
    expect(statuses(view)).toEqual({
      'api-server': 'working',
      'infra-deploy': 'needs_input',
      'docs-translate': 'working',
      'lint-fix': 'failed',
      'release-notes': 'working',
      research: 'idle',
      'code-review': 'working',
    });
    const api = view.sessions.find((s) => s.name === 'api-server');
    expect(api?.subagents.filter((a) => a.status === 'running')).toHaveLength(1);
  });

  it('완료(done)가 나온다', () => {
    // then
    expect(statuses(viewAt(8000))['docs-translate']).toBe('done');
  });

  it('메시지 다섯 종류: 답함·답 대기·화면 밖에서 옴·전송 실패·상대 종료로 답할 수 없음', () => {
    // when
    const view = viewAt(25_000);
    const byBody = Object.fromEntries(view.messages.map((m) => [m.summary || m.preview, m]));
    // then
    expect(byBody['Can you translate the new login error messages?']?.reply).toBe('replied');
    expect(byBody['Done — see docs/errors.md']?.reply).toBe('awaiting');
    expect(byBody['Hi from the other laptop']?.from.sessionId).toBeNull();
    expect(byBody['Release notes are ready']?.sendResult).toBe('failed');
    expect(byBody['Could you check the benchmark numbers?']?.reply).toBe('cannot_reply');
    expect(statuses(view)['code-review']).toBe('ended');
  });

  it('바퀴 끝에는 모두 퇴근하고, 다음 바퀴 전에 화면에서 사라진다', () => {
    // then
    expect(new Set(Object.values(statuses(viewAt(31_000))))).toEqual(new Set(['ended']));
    expect(viewAt(ROUND_MS - 1).sessions).toEqual([]);
  });

  it('바퀴마다 세션 id가 달라 지난 바퀴 기록과 겹치지 않는다', () => {
    // then
    expect(demoSessionId('api', 0)).not.toBe(demoSessionId('api', 1));
    const ids = (round: number): Set<unknown> =>
      new Set(demoScenario(round).map((s) => s.hook['session_id']));
    expect([...ids(0)].some((id) => ids(1).has(id))).toBe(false);
  });

  it('모든 단계가 한 바퀴 안에 있고 시각순이다', () => {
    // given
    const steps = demoScenario(0);
    // then
    expect(steps.every((s) => s.at >= 0 && s.at < ROUND_MS)).toBe(true);
    expect(steps.map((s) => s.at)).toEqual([...steps.map((s) => s.at)].sort((a, b) => a - b));
  });
});
