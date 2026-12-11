import { describe, expect, it, vi } from 'vitest';
import { emptyState, reduce } from '../../src/core/index.js';
import { parseAgents, Reconciler } from '../../src/server/reconciler.js';
import { ReorderBuffer } from '../../src/server/reorder.js';
import { deserialize, serialize, SNAPSHOT_TTL_MS } from '../../src/server/snapshot.js';
import { parseIncomingEvent } from '../../src/server/validate.js';
import type { SanitizedEvent } from '../../src/shared/event.js';

const T0 = 1_800_000_000_000;
const event = (overrides: Partial<SanitizedEvent> = {}): SanitizedEvent => ({
  v: 1,
  at: T0,
  socket: null,
  sessionId: 's1',
  event: 'Stop',
  ...overrides,
});

describe('parseIncomingEvent', () => {
  it('올바른 이벤트는 같은 내용의 새 객체로 돌려준다', () => {
    // given
    const body = event({
      promptId: 'p1',
      tool: { name: 'Bash', target: 'ls', inputHash: 'abc' },
      prompt: { kind: 'user', preview: 'hi' },
      backgroundTasks: [{ id: 'b', type: 'shell', status: 'running' }],
    });
    // when
    const result = parseIncomingEvent(JSON.parse(JSON.stringify(body)));
    // then
    expect(result).toEqual(body);
    expect(result).not.toBe(body);
  });

  it.each([
    ['버전 다름', { ...event(), v: 2 }],
    ['at 없음', { ...event(), at: 'x' }],
    ['모르는 이벤트', { ...event(), event: 'Hack' }],
    ['session 없음', { ...event(), sessionId: '' }],
    ['배열', []],
    ['null', null],
  ])('%s 이면 null', (_name, body) => {
    // then
    expect(parseIncomingEvent(body)).toBeNull();
  });

  it('스키마 밖 필드와 __proto__는 버린다', () => {
    // given
    const body = JSON.parse(
      `{"v":1,"at":${T0},"socket":null,"sessionId":"s1","event":"Stop","transcript_path":"x","__proto__":{"polluted":true}}`,
    ) as unknown;
    // when
    const result = parseIncomingEvent(body) as unknown as Record<string, unknown>;
    // then
    expect(result['transcript_path']).toBeUndefined();
    expect(result['polluted']).toBeUndefined();
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
  });

  it('pid는 양의 정수, 실행 위치는 짧은 소문자 단어만 받는다', () => {
    // then
    expect(parseIncomingEvent({ ...event(), pid: 4321, entrypoint: 'cli' })).toMatchObject({
      pid: 4321,
      entrypoint: 'cli',
    });
    const bad = parseIncomingEvent({ ...event(), pid: '12; calc', entrypoint: 'cli & calc' });
    expect(bad).not.toHaveProperty('pid');
    expect(bad).not.toHaveProperty('entrypoint');
    expect(parseIncomingEvent({ ...event(), pid: -1 })).not.toHaveProperty('pid');
    expect(parseIncomingEvent({ ...event(), pid: 1.5 })).not.toHaveProperty('pid');
  });

  it('문자열의 제어 문자를 다시 지우고 120자로 자른다', () => {
    // given
    const body = { ...event(), sessionTitle: `\u001b[31m${'x'.repeat(300)}` };
    // when
    const result = parseIncomingEvent(body);
    // then
    expect(result?.sessionTitle?.startsWith('xxx')).toBe(true);
    expect([...(result?.sessionTitle ?? '')]).toHaveLength(120);
  });
});

describe('ReorderBuffer', () => {
  it('창(250ms)이 지나기 전에는 내보내지 않는다', () => {
    // given
    const buffer = new ReorderBuffer(250);
    buffer.push(event(), T0);
    // then
    expect(buffer.flush(T0 + 249)).toEqual([]);
    expect(buffer.flush(T0 + 250)).toHaveLength(1);
  });

  it('늦게 도착했지만 시각이 이른 이벤트를 앞에 둔다', () => {
    // given: Pre(at+6)가 PermissionRequest(at+0)보다 먼저 도착
    const buffer = new ReorderBuffer(250);
    buffer.push(event({ event: 'PreToolUse', at: T0 + 6 }), T0);
    buffer.push(event({ event: 'PermissionRequest', at: T0 }), T0 + 5);
    // when
    const out = buffer.flush(T0 + 250);
    // then
    expect(out.map((e) => e.event)).toEqual(['PermissionRequest', 'PreToolUse']);
    expect(buffer.size).toBe(0);
  });

  it('다른 세션의 이벤트는 기다리게 둔다', () => {
    // given
    const buffer = new ReorderBuffer(250);
    buffer.push(event({ sessionId: 'a' }), T0);
    buffer.push(event({ sessionId: 'b', at: T0 - 100 }), T0 + 200);
    // when
    const out = buffer.flush(T0 + 250);
    // then
    expect(out.map((e) => e.sessionId)).toEqual(['a']);
    expect(buffer.size).toBe(1);
  });

  it('force면 모두 내보낸다', () => {
    // given
    const buffer = new ReorderBuffer(250);
    buffer.push(event(), T0);
    // then
    expect(buffer.flush(T0, true)).toHaveLength(1);
  });
});

describe('snapshot', () => {
  const state = reduce(
    emptyState(),
    {
      type: 'event',
      event: event({ event: 'UserPromptSubmit', promptId: 'p1', sessionTitle: 'lab' }),
    },
    T0,
  );

  it('저장했다 불러오면 세션이 남고 복원 표시가 붙는다', () => {
    // when
    const restored = deserialize(serialize(state, T0), T0 + 1000);
    // then
    expect(restored?.sessions.get('s1')).toMatchObject({
      title: 'lab',
      turnOpen: true,
      restored: true,
    });
    expect(restored?.sessions.get('s1')?.openTools).toBeInstanceOf(Map);
  });

  it('24시간이 지난 스냅샷은 버린다', () => {
    // then
    expect(deserialize(serialize(state, T0), T0 + SNAPSHOT_TTL_MS + 1)).toBeNull();
  });

  it.each([
    ['깨진 JSON', '{'],
    ['버전 다름', JSON.stringify({ version: 9, savedAt: T0 })],
    ['미래 시각', JSON.stringify({ version: 1, savedAt: T0 + 10 * 60_000, sessions: [] })],
  ])('%s 이면 null', (_name, text) => {
    // then
    expect(deserialize(text, T0)).toBeNull();
  });

  it('pid·실행 위치·대화 여부가 없는 옛 스냅샷도 읽는다', () => {
    // given: 필드를 더하기 전 형식
    const data = JSON.parse(serialize(state, T0)) as { sessions: Record<string, unknown>[] };
    for (const s of data.sessions) {
      delete s['pid'];
      delete s['entrypoint'];
      delete s['prompted'];
    }
    // when
    const restored = deserialize(JSON.stringify(data), T0)?.sessions.get('s1');
    // then: 마지막 입력이 있으면 대화가 있었던 것으로 본다
    expect(restored).toMatchObject({ pid: null, entrypoint: null, prompted: true });
  });

  it('형식이 틀린 세션 항목은 버리고 나머지는 살린다', () => {
    // given
    const data = JSON.parse(serialize(state, T0)) as { sessions: unknown[] };
    data.sessions.push({ id: 'bad', firstSeenAt: 'x' });
    // when
    const restored = deserialize(JSON.stringify(data), T0);
    // then
    expect([...(restored?.sessions.keys() ?? [])]).toEqual(['s1']);
  });
});

describe('parseAgents', () => {
  it('필요한 필드만 추리고 상태 값을 검증한다', () => {
    // given
    const stdout = `\uFEFF${JSON.stringify([
      {
        pid: 1,
        cwd: '/w',
        kind: 'interactive',
        startedAt: 1,
        sessionId: 'a',
        name: '작업',
        status: 'busy',
      },
      { sessionId: 'b', status: 'weird', state: 'done', id: '812cf9ae' },
      { name: 'no id' },
    ])}`;
    // then
    expect(parseAgents(stdout)).toEqual([
      { sessionId: 'a', name: '작업', cwd: '/w', status: 'busy', backgroundState: null, pid: 1 },
      { sessionId: 'b', name: null, cwd: null, status: null, backgroundState: 'done', pid: null },
    ]);
  });

  it('배열이 아니면 예외', () => {
    // then
    expect(() => parseAgents('{}')).toThrow();
  });
});

describe('Reconciler', () => {
  it('실행 결과를 관찰로 넘긴다', async () => {
    // given
    const onObserve = vi.fn();
    const reconciler = new Reconciler({
      run: () => Promise.resolve('[{"sessionId":"a","status":"idle"}]'),
      onObserve,
      isActive: () => true,
      needsAttention: () => false,
    });
    // when
    await reconciler.runOnce();
    // then
    expect(onObserve).toHaveBeenCalledWith([
      { sessionId: 'a', name: null, cwd: null, status: 'idle', backgroundState: null, pid: null },
    ]);
  });

  it('claude CLI가 없으면(ENOENT) 스스로 꺼진다', async () => {
    // given
    const onDisabled = vi.fn();
    const run = vi.fn(() => Promise.reject(Object.assign(new Error('x'), { code: 'ENOENT' })));
    const reconciler = new Reconciler({
      run,
      onObserve: vi.fn(),
      isActive: () => true,
      needsAttention: () => false,
      onDisabled,
    });
    // when
    await reconciler.runOnce();
    await reconciler.runOnce();
    // then
    expect(onDisabled).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledOnce();
    expect(reconciler.disabledReason).toContain('ENOENT');
  });

  it('일시적 실패(형식 오류)는 꺼지지 않고 다음에 다시 시도한다', async () => {
    // given
    const run = vi.fn(() => Promise.resolve('not json'));
    const reconciler = new Reconciler({
      run,
      onObserve: vi.fn(),
      isActive: () => true,
      needsAttention: () => false,
    });
    // when
    await reconciler.runOnce();
    await reconciler.runOnce();
    // then
    expect(run).toHaveBeenCalledTimes(2);
    expect(reconciler.disabledReason).toBeNull();
  });
});

describe('snapshot 이력', () => {
  const withHistory = reduce(
    emptyState(),
    { type: 'event', event: event({ event: 'SessionStart', sessionTitle: 'lab' }) },
    T0,
  );

  it('이력을 저장했다 불러오고 id 번호를 이어 간다', () => {
    // when
    const restored = deserialize(serialize(withHistory, T0), T0 + 1000);
    // then
    expect(restored?.history).toEqual(withHistory.history);
    expect(restored?.historySeq).toBe(withHistory.historySeq);
  });

  it('이력이 없는 옛 스냅샷도 읽는다(빈 이력)', () => {
    // given
    const old = JSON.parse(serialize(withHistory, T0)) as Record<string, unknown>;
    delete old['history'];
    // when
    const restored = deserialize(JSON.stringify(old), T0 + 1000);
    // then
    expect(restored?.sessions.size).toBe(1);
    expect(restored?.history).toEqual([]);
    expect(restored?.historySeq).toBe(0);
  });

  it('형식이 틀린 이력 항목은 버린다', () => {
    // given
    const data = JSON.parse(serialize(withHistory, T0)) as Record<string, unknown>;
    data['history'] = [
      ...(data['history'] as unknown[]),
      {
        id: '9',
        at: T0,
        sessionId: 's',
        name: 'x',
        kind: 'hacked',
        detail: '',
        waitedMs: null,
        to: null,
      },
      'junk',
    ];
    // when
    const restored = deserialize(JSON.stringify(data), T0 + 1000);
    // then
    expect(restored?.history).toHaveLength(withHistory.history.length);
  });
});
