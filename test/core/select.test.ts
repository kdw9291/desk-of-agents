import { describe, expect, it } from 'vitest';
import { ENDED_HOLD_MS, ENDED_HOLD_NO_OPEN_MS } from '../../src/core/constants.js';
import { emptyState, selectView } from '../../src/core/index.js';
import { T0, ev, run, tool } from './helpers.js';

describe('selectView', () => {
  it('세션을 처음 본 순서로 정렬하고 상태·이름·마지막 도구를 담는다', () => {
    // when
    const state = run([
      ev('SessionStart', {
        sessionId: 'b',
        sessionTitle: 'beta',
        source: 'startup',
        promptId: undefined,
      }),
      ev('UserPromptSubmit', { sessionId: 'a', at: T0 + 1, cwd: '/w/alpha' }),
      ev('PreToolUse', {
        sessionId: 'a',
        at: T0 + 2,
        toolUseId: 't',
        tool: tool('Bash', 'npm test'),
      }),
    ]);
    const view = selectView(state, T0 + 3);
    // then
    expect(view.generatedAt).toBe(T0 + 3);
    expect(view.sessions.map((s) => [s.id, s.name, s.status])).toEqual([
      ['b', 'beta', 'idle'],
      ['a', 'alpha', 'working'],
    ]);
    expect(view.sessions[1]?.lastTool).toEqual({ name: 'Bash', target: 'npm test' });
  });

  it('needs_input이면 대기 도구와 진입 시각을 담고, 서브에이전트에도 표시한다', () => {
    // when
    const state = run([
      ev('UserPromptSubmit'),
      ev('SubagentStart', { at: T0 + 1, agentId: 'a1', agentType: 'Explore' }),
      ev('PermissionRequest', { at: T0 + 2, agentId: 'a1', tool: tool('Bash', 'rm x') }),
    ]);
    const [session] = selectView(state, T0 + 3).sessions;
    // then
    expect(session).toMatchObject({
      status: 'needs_input',
      needsInputSince: T0 + 2,
      pending: { name: 'Bash', target: 'rm x' },
    });
    expect(session?.subagents).toEqual([
      { id: 'a1', type: 'Explore', status: 'running', lastTool: null, needsInput: true },
    ]);
  });

  it('이어 열 수 있는 종료 세션은 책상이 사라진 뒤에도 resumable로 알려 준다', () => {
    // given: 대화가 있고 폴더를 아는 세션(a), 대화 없이 끝난 세션(b), 실행 중인 세션(c)
    const state = run([
      ev('UserPromptSubmit', { sessionId: 'a', cwd: '/w/a' }),
      ev('SessionEnd', { sessionId: 'a', at: T0 + 1, reason: 'exit' }),
      ev('SessionStart', { sessionId: 'b', at: T0 + 2, source: 'startup', promptId: undefined }),
      ev('SessionEnd', { sessionId: 'b', at: T0 + 3, reason: 'exit' }),
      ev('UserPromptSubmit', { sessionId: 'c', at: T0 + 4, cwd: '/w/c' }),
    ]);
    // when: 책상이 사라질 만큼 지난 뒤
    const view = selectView(state, T0 + ENDED_HOLD_MS + 10);
    // then
    expect(view.sessions.map((s) => s.id)).toEqual(['c']);
    expect(view.resumable).toEqual(['a']);
  });

  it('종료 책상은 1분 동안 남아 있어 그 사이 눌러 이어 열 수 있다', () => {
    // given
    const state = run([ev('SessionEnd', { reason: 'exit' })]);
    // then
    expect(ENDED_HOLD_MS).toBe(60_000);
    expect(selectView(state, T0 + 59_000).sessions).toHaveLength(1);
  });

  it('열기가 꺼져 있으면(데모) 종료 책상은 10초 뒤 사라진다', () => {
    // given
    const state = run([ev('SessionEnd', { reason: 'exit' })]);
    // then
    expect(selectView(state, T0 + 10_000, ENDED_HOLD_NO_OPEN_MS).sessions).toHaveLength(1);
    expect(selectView(state, T0 + 10_001, ENDED_HOLD_NO_OPEN_MS).sessions).toHaveLength(0);
  });

  it('종료된 세션은 ENDED_HOLD 동안만 보여 준다', () => {
    // given
    const state = run([ev('SessionEnd', { reason: 'exit' })]);
    // then
    expect(selectView(state, T0 + ENDED_HOLD_MS).sessions).toHaveLength(1);
    expect(selectView(state, T0 + ENDED_HOLD_MS + 1).sessions).toHaveLength(0);
  });

  it('실패 오류와 미답 메시지 수를 담는다', () => {
    // when
    const state = run([
      ev('SessionStart', {
        sessionId: 'b',
        sessionTitle: 'lab-b',
        source: 'startup',
        promptId: undefined,
      }),
      ev('StopFailure', { at: T0 + 1, error: 'rate_limit' }),
      ev('PostToolUse', {
        at: T0 + 2,
        toolUseId: 't',
        tool: tool('SendMessage', 'lab-b'),
        send: { to: 'lab-b', summary: 's', preview: 'hi', messageHash: 'h' },
        sendResult: { success: true, msgId: 'm1', display: '' },
      }),
    ]);
    const view = selectView(state, T0 + 3);
    // then
    expect(view.sessions.find((s) => s.id === 's1')?.error).toBe('rate_limit');
    expect(view.sessions.find((s) => s.id === 'b')?.unanswered).toBe(1);
    expect(view.messages[0]).toMatchObject({
      id: 'm1',
      from: { sessionId: 's1' },
      to: { sessionId: 'b', name: 'lab-b' },
      reply: 'awaiting',
    });
  });

  it('빈 상태', () => {
    // then
    expect(selectView(emptyState(), T0)).toEqual({
      generatedAt: T0,
      sessions: [],
      messages: [],
      history: [],
      resumable: [],
    });
  });
});
