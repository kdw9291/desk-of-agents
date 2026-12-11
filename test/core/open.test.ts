import { describe, expect, it } from 'vitest';
import { newSession, type SessionFacts } from '../../src/core/facts.js';
import { openPlan } from '../../src/core/open.js';
import { selectView } from '../../src/core/select.js';
import { T0, ev, run } from './helpers.js';

function facts(overrides: Partial<SessionFacts> = {}): SessionFacts {
  return {
    ...newSession('s1', T0),
    cwd: 'C:\\work',
    pid: 100,
    entrypoint: 'cli',
    prompted: true,
    ...overrides,
  };
}

describe('openPlan: 실행 중인 세션', () => {
  it('터미널 세션은 기존 창으로 이동한다', () => {
    // then
    expect(openPlan(facts(), false)).toEqual({ action: 'focus', reason: null });
  });

  it('데스크톱 앱 세션은 앱에서 연다', () => {
    // then
    expect(openPlan(facts({ entrypoint: 'claude-desktop' }), false).action).toBe('desktop');
  });

  it('-p 세션은 창이 없어 열 수 없다', () => {
    // then
    expect(openPlan(facts({ entrypoint: 'sdk-cli' }), false)).toEqual({
      action: 'none',
      reason: 'no_window',
    });
  });

  it('pid를 모르면 창을 찾을 수 없다', () => {
    // then
    expect(openPlan(facts({ pid: null }), false)).toEqual({ action: 'none', reason: 'no_process' });
  });

  it('실행 중인 세션은 대화가 있어도 새 창에서 이어 열지 않는다', () => {
    // then
    expect(openPlan(facts({ pid: null, entrypoint: null }), false).action).not.toBe('resume');
  });
});

describe('openPlan: 종료된 세션', () => {
  it('대화와 작업 폴더가 있으면 새 창에서 이어 연다', () => {
    // then
    expect(openPlan(facts(), true)).toEqual({ action: 'resume', reason: null });
  });

  it('데스크톱 앱 세션도 종료됐으면 이어 열기', () => {
    // then
    expect(openPlan(facts({ entrypoint: 'claude-desktop' }), true).action).toBe('resume');
  });

  it('대화가 한 번도 없었으면 이어 열 것이 없다', () => {
    // then
    expect(openPlan(facts({ prompted: false }), true)).toEqual({
      action: 'none',
      reason: 'no_conversation',
    });
  });

  it('작업 폴더를 모르면 열 수 없다', () => {
    // then
    expect(openPlan(facts({ cwd: null }), true)).toEqual({ action: 'none', reason: 'no_folder' });
  });
});

describe('selectView: 열기 방법', () => {
  it('종료된 세션의 뷰에는 이어 열기가 실린다', () => {
    // given
    const state = run([
      ev('SessionStart', { cwd: 'C:\\work', pid: 9, entrypoint: 'cli' }),
      ev('UserPromptSubmit', { at: T0 + 1 }),
      ev('SessionEnd', { at: T0 + 2, reason: 'prompt_input_exit' }),
    ]);
    // when
    const view = selectView(state, T0 + 3);
    // then
    expect(view.sessions[0]?.open).toEqual({ action: 'resume', reason: null });
  });
});
