// 03-messages.md: 송수신 짝짓기, 수신자 식별, 답장, 상대 종료
import { describe, expect, it } from 'vitest';
import { PAIR_WINDOW_MS } from '../../src/core/constants.js';
import { stripRef, unansweredCount } from '../../src/core/messages.js';
import type { OfficeState } from '../../src/core/reduce.js';
import type { SanitizedEvent } from '../../src/shared/event.js';
import { T0, ev, run } from './helpers.js';

const ADDR = { a: '\\\\.\\pipe\\LOCAL\\cc-msg-aaa', b: '\\\\.\\pipe\\LOCAL\\cc-msg-bbb' };

/** 세션 a(lab-a), b(lab-b)가 이름·주소를 알린 상태 */
const intro: SanitizedEvent[] = [
  ev('SessionStart', {
    sessionId: 'a',
    socket: ADDR.a,
    sessionTitle: 'lab-a',
    source: 'startup',
    promptId: undefined,
  }),
  ev('SessionStart', {
    sessionId: 'b',
    socket: ADDR.b,
    sessionTitle: 'lab-b',
    source: 'startup',
    promptId: undefined,
  }),
];

function send(from: string, to: string, body: string, at: number, success = true): SanitizedEvent {
  return ev('PostToolUse', {
    sessionId: from,
    at,
    toolUseId: `t-${from}-${at}`,
    tool: { name: 'SendMessage', target: to, inputHash: 'x' },
    send: { to, summary: `${body} 요약`, preview: body, messageHash: `h(${body})` },
    sendResult: success
      ? { success: true, msgId: `m-${from}-${at}`, display: 'sent' }
      : { success: false, msgId: null, display: 'Not sent — no agent' },
  });
}

function receive(
  to: string,
  fromAddress: string,
  fromName: string,
  body: string,
  at: number,
): SanitizedEvent {
  return ev('UserPromptSubmit', {
    sessionId: to,
    at,
    promptId: `p-${to}-${at}`,
    prompt: {
      kind: 'message',
      from: `uds:${fromAddress}`,
      fromName,
      fromMode: 'prompting',
      preview: body,
      bodyHash: `h(${body})`,
    },
  });
}

function only(state: OfficeState) {
  expect(state.messages).toHaveLength(1);
  const [message] = state.messages;
  if (!message) throw new Error('메시지 없음');
  return message;
}

describe('송수신 짝짓기', () => {
  it('송신 뒤 수신이 오면 한 메시지로 짝짓는다', () => {
    // when
    const state = run([
      ...intro,
      send('a', 'lab-b [aea02b]', 'ping', T0 + 10),
      receive('b', ADDR.a, 'lab-a', 'ping', T0 + 26),
    ]);
    // then
    expect(only(state)).toMatchObject({
      id: 'm-a-' + (T0 + 10),
      fromSession: 'a',
      toSession: 'b',
      sentAt: T0 + 10,
      receivedAt: T0 + 26,
      sendResult: 'sent',
      reply: 'awaiting',
    });
  });

  it('수신이 송신보다 먼저 도착해도 같은 결과다', () => {
    // when
    const state = run([
      ...intro,
      receive('b', ADDR.a, 'lab-a', 'ping', T0 + 26),
      send('a', 'lab-b', 'ping', T0 + 30),
    ]);
    // then
    expect(only(state)).toMatchObject({
      fromSession: 'a',
      toSession: 'b',
      receivedAt: T0 + 26,
      sentAt: T0 + 30,
    });
  });

  it('본문 해시가 다르면 짝짓지 않는다', () => {
    // when
    const state = run([
      ...intro,
      send('a', 'lab-b', 'ping', T0 + 10),
      receive('b', ADDR.a, 'lab-a', 'other', T0 + 20),
    ]);
    // then
    expect(state.messages).toHaveLength(2);
  });

  it('PAIR_WINDOW보다 멀면 짝짓지 않는다', () => {
    // when
    const state = run([
      ...intro,
      send('a', 'lab-b', 'ping', T0 + 10),
      receive('b', ADDR.a, 'lab-a', 'ping', T0 + 11 + PAIR_WINDOW_MS),
    ]);
    // then
    expect(state.messages).toHaveLength(2);
  });

  it('주소로 받는 사람을 찾는다(to가 uds: 주소)', () => {
    // when
    const state = run([...intro, send('a', `uds:${ADDR.b}`, 'ping', T0 + 10)]);
    // then
    expect(only(state).toSession).toBe('b');
  });

  it('같은 이름의 세션이 둘이면 받는 사람을 연결하지 않는다', () => {
    // given
    const twin = ev('SessionStart', {
      sessionId: 'b2',
      sessionTitle: 'lab-b',
      source: 'startup',
      promptId: undefined,
    });
    // when
    const state = run([...intro, twin, send('a', 'lab-b', 'ping', T0 + 10)]);
    // then
    expect(only(state)).toMatchObject({ toSession: null, toName: 'lab-b' });
  });

  it('보낸 쪽 기록이 없으면 수신만으로 기록하고 발신자는 주소로 찾는다', () => {
    // when
    const state = run([...intro, receive('b', ADDR.a, 'lab-a', 'ping', T0 + 10)]);
    // then
    expect(only(state)).toMatchObject({
      fromSession: 'a',
      toSession: 'b',
      sendResult: 'unknown',
      reply: 'awaiting',
    });
  });

  it('주소를 모르면 태그의 이름으로 발신자를 표시한다', () => {
    // when
    const state = run([
      ...intro,
      receive('b', '\\\\.\\pipe\\LOCAL\\cc-msg-zzz', 'stranger', 'hi', T0 + 10),
    ]);
    // then
    expect(only(state)).toMatchObject({ fromSession: null, fromName: 'stranger' });
  });

  it('송신 실패는 not_applicable이고 실패 문구를 남긴다', () => {
    // when
    const state = run([...intro, send('a', 'lab-b', 'ping', T0 + 10, false)]);
    // then
    expect(only(state)).toMatchObject({
      sendResult: 'failed',
      reply: 'not_applicable',
      failReason: 'Not sent — no agent',
    });
  });
});

describe('답장 판정', () => {
  it('상대가 이후 성공적으로 보내면 미답 메시지가 모두 replied가 된다', () => {
    // when
    const state = run([
      ...intro,
      send('a', 'lab-b', 'q1', T0 + 10),
      send('a', 'lab-b', 'q2', T0 + 20),
      send('b', 'lab-a', 'answer', T0 + 30),
    ]);
    // then
    const [q1, q2, answer] = state.messages;
    expect(q1?.reply).toBe('replied');
    expect(q2?.reply).toBe('replied');
    expect(q1?.repliedBy).toBe(answer?.id);
    expect(answer?.reply).toBe('awaiting');
  });

  it('상대의 송신이 실패하면 답장으로 치지 않는다', () => {
    // when
    const state = run([
      ...intro,
      send('a', 'lab-b', 'q1', T0 + 10),
      send('b', 'lab-a', 'answer', T0 + 30, false),
    ]);
    // then
    expect(state.messages[0]?.reply).toBe('awaiting');
  });

  it('보낸 쪽이 종료되면 미답 메시지는 cannot_reply', () => {
    // when
    const state = run([
      ...intro,
      send('a', 'lab-b', 'q1', T0 + 10),
      ev('SessionEnd', { sessionId: 'a', at: T0 + 20, reason: 'exit' }),
    ]);
    // then
    expect(only(state).reply).toBe('cannot_reply');
  });

  it('받는 쪽이 종료돼도 cannot_reply', () => {
    // when
    const state = run([
      ...intro,
      send('a', 'lab-b', 'q1', T0 + 10),
      ev('SessionEnd', { sessionId: 'b', at: T0 + 20, reason: 'exit' }),
    ]);
    // then
    expect(only(state).reply).toBe('cannot_reply');
  });

  it('reconcile로 사라진 세션도 cannot_reply로 만든다', async () => {
    // given
    const { reduce } = await import('../../src/core/reduce.js');
    const seen = reduce(
      run([...intro, send('a', 'lab-b', 'q1', T0 + 10)]),
      {
        type: 'reconcile',
        agents: ['a', 'b'].map((id) => ({
          sessionId: id,
          name: null,
          cwd: null,
          status: 'idle',
          backgroundState: null,
        })),
      },
      T0 + 10_000,
    );
    // when
    const state = reduce(
      seen,
      {
        type: 'reconcile',
        agents: [{ sessionId: 'b', name: null, cwd: null, status: 'idle', backgroundState: null }],
      },
      T0 + 20_000,
    );
    // then
    expect(only(state).reply).toBe('cannot_reply');
  });

  it('미답 개수는 받는 세션 기준으로 센다', () => {
    // when
    const state = run([
      ...intro,
      send('a', 'lab-b', 'q1', T0 + 10),
      send('a', 'lab-b', 'q2', T0 + 11),
    ]);
    // then
    expect(unansweredCount(state.messages, 'b')).toBe(2);
    expect(unansweredCount(state.messages, 'a')).toBe(0);
  });
});

describe('stripRef', () => {
  it.each([
    ['lab-b [aea02b]', 'lab-b'],
    ['lab-b', 'lab-b'],
    ['[x]', '[x]'],
  ])('%s → %s', (input, expected) => {
    // then
    expect(stripRef(input)).toBe(expected);
  });
});
