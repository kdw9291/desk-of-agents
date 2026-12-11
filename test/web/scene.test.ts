import { describe, expect, it } from 'vitest';
import {
  CANNOT_REPLY_NOTE_MS,
  FLIGHT_MS,
  FLIGHT_STAGGER_MS,
  LOOK_AROUND_MS,
  MAX_QUEUED_FLIGHTS,
  countDoneToday,
  SceneBuilder,
} from '../../src/web/scene/builder.js';
import type { HistoryKind, HistoryView } from '../../src/shared/view.js';
import { layoutScene, stationAt, type Geometry } from '../../src/web/scene/layout.js';
import { HOUR, message, NOW, session, view } from './view-fixtures.js';

describe('SceneBuilder 스테이션', () => {
  it('세션을 스테이션으로 바꾸고 요약을 만든다', () => {
    // given
    const builder = new SceneBuilder();
    builder.update(
      view([
        session('a', {
          status: 'working',
          lastTool: { name: 'Bash', target: 'ls' },
          unanswered: 2,
        }),
        session('b', {
          status: 'needs_input',
          needsInputSince: NOW - HOUR,
          pending: { name: 'Edit', target: 'x.ts' },
        }),
        session('c', { status: 'ended', endedReason: 'vanished' }),
      ]),
      NOW,
    );
    // when
    const scene = builder.scene(NOW);
    // then
    const [a, b, c] = scene.stations;
    expect(a).toMatchObject({
      status: 'working',
      tool: { name: 'Bash' },
      activity: 'Bash · ls',
      unanswered: 2,
    });
    expect(b).toMatchObject({
      waitLevel: 'long',
      waitRatio: 0.5,
      waitedMs: HOUR,
      tool: { name: 'Edit' },
    });
    expect(c?.vanished).toBe(true);
    expect(scene.summary).toMatchObject({ total: 3, unanswered: 2 });
    expect(scene.summary.counts).toMatchObject({ working: 1, needs_input: 1, ended: 1, done: 0 });
  });

  it('대기 비율은 2시간에서 1로 멈춘다', () => {
    // given
    const builder = new SceneBuilder();
    builder.update(
      view([session('a', { status: 'needs_input', needsInputSince: NOW - 5 * HOUR })]),
      NOW,
    );
    // then
    expect(builder.scene(NOW).stations[0]).toMatchObject({ waitRatio: 1, waitLevel: 'very_long' });
  });

  it('실행 중인 서브에이전트만 보조로 둔다', () => {
    // given
    const builder = new SceneBuilder();
    builder.update(
      view([
        session('a', {
          subagents: [
            { id: 's1', type: 'Explore', status: 'running', lastTool: null, needsInput: true },
            { id: 's2', type: 'Plan', status: 'finished', lastTool: null, needsInput: false },
          ],
        }),
      ]),
      NOW,
    );
    // then
    expect(builder.scene(NOW).stations[0]?.helpers).toEqual([
      { id: 's1', type: 'Explore', needsInput: true, tool: null },
    ]);
  });
});

describe('SceneBuilder 메시지 비행', () => {
  const ab = [session('a'), session('b')];

  it('첫 뷰에 이미 있던 메시지는 날리지 않는다', () => {
    // given
    const builder = new SceneBuilder();
    // when
    builder.update(view(ab, [message('m1', 'a', 'b')]), NOW);
    // then
    expect(builder.scene(NOW).flights).toEqual([]);
  });

  it('새 메시지는 비행을 만들고 FLIGHT_MS 뒤 사라진다', () => {
    // given
    const builder = new SceneBuilder();
    builder.update(view(ab), NOW);
    // when
    builder.update(view(ab, [message('m1', 'a', 'b')]), NOW + 100);
    // then
    expect(builder.scene(NOW + 100).flights).toEqual([
      {
        messageId: 'm1',
        fromId: 'a',
        toId: 'b',
        kind: 'send',
        failed: false,
        startedAt: NOW + 100,
        durationMs: FLIGHT_MS,
      },
    ]);
    expect(builder.scene(NOW + 100 + FLIGHT_MS).flights).toEqual([]);
  });

  it('같은 메시지는 한 번만 날린다', () => {
    // given
    const builder = new SceneBuilder();
    builder.update(view(ab), NOW);
    builder.update(view(ab, [message('m1', 'a', 'b')]), NOW);
    // when
    builder.update(view(ab, [message('m1', 'a', 'b', { reply: 'replied' })]), NOW + 10);
    // then
    expect(builder.scene(NOW + 10).flights).toHaveLength(1);
  });

  it('앞선 역방향 메시지가 있으면 답장, 전송 실패는 failed', () => {
    // given
    const builder = new SceneBuilder();
    builder.update(view(ab, [message('m1', 'a', 'b')]), NOW);
    // when
    builder.update(
      view(ab, [
        message('m1', 'a', 'b'),
        message('m2', 'b', 'a', { sentAt: NOW + 5 }),
        message('m3', 'a', 'b', { sentAt: NOW + 6, sendResult: 'failed' }),
      ]),
      NOW + 10,
    );
    // then
    const flights = builder.scene(NOW + 10).flights;
    expect(flights.map((f) => [f.messageId, f.kind, f.failed])).toEqual([
      ['m2', 'reply', false],
      ['m3', 'reply', true],
    ]);
  });

  it('화면에 없는 상대와의 메시지는 문(null)에서 들어오거나 문으로 나간다', () => {
    // given
    const builder = new SceneBuilder();
    builder.update(view(ab), NOW);
    // when
    builder.update(
      view(ab, [
        message('m1', 'a', 'zzz'),
        { ...message('m2', 'a', 'b'), from: { sessionId: null, name: '?' } },
      ]),
      NOW,
    );
    // then
    expect(builder.scene(NOW).flights.map((f) => [f.messageId, f.fromId, f.toId])).toEqual([
      ['m1', 'a', null],
      ['m2', null, 'b'],
    ]);
  });

  it('양쪽 다 화면에 없으면 날리지 않는다', () => {
    // given
    const builder = new SceneBuilder();
    builder.update(view(ab), NOW);
    // when
    builder.update(view(ab, [message('m1', 'x', 'y')]), NOW);
    // then
    expect(builder.scene(NOW).flights).toEqual([]);
  });

  it('한꺼번에 온 메시지는 FLIGHT_STAGGER_MS 간격으로 차례로 출발한다', () => {
    // given
    const builder = new SceneBuilder();
    builder.update(view(ab), NOW);
    // when
    builder.update(view(ab, [message('m1', 'a', 'b'), message('m2', 'a', 'b')]), NOW);
    builder.update(
      view(ab, [message('m1', 'a', 'b'), message('m2', 'a', 'b'), message('m3', 'b', 'a')]),
      NOW + 100,
    );
    // then
    expect(builder.scene(NOW + 100).flights.map((f) => f.startedAt - NOW)).toEqual([
      0,
      FLIGHT_STAGGER_MS,
      FLIGHT_STAGGER_MS * 2,
    ]);
  });

  it('출발 전 비행도 장면에 남아 있다가 제 시간에 끝난다', () => {
    // given
    const builder = new SceneBuilder();
    builder.update(view(ab), NOW);
    builder.update(view(ab, [message('m1', 'a', 'b'), message('m2', 'a', 'b')]), NOW);
    // then
    expect(builder.scene(NOW + FLIGHT_MS).flights.map((f) => f.messageId)).toEqual(['m2']);
    expect(builder.scene(NOW + FLIGHT_STAGGER_MS + FLIGHT_MS).flights).toEqual([]);
  });

  it('밀린 비행이 MAX_QUEUED_FLIGHTS를 넘으면 넘친 것은 날리지 않는다', () => {
    // given
    const builder = new SceneBuilder();
    builder.update(view(ab), NOW);
    const burst = Array.from({ length: MAX_QUEUED_FLIGHTS + 3 }, (_, i) =>
      message(`m${i}`, 'a', 'b'),
    );
    // when
    builder.update(view(ab, burst), NOW);
    // then
    expect(builder.scene(NOW).flights).toHaveLength(MAX_QUEUED_FLIGHTS);
  });
});

describe('SceneBuilder 쪽지와 연결', () => {
  it('받은 쪽지를 답 대기·도착 전·답할 수 없음으로 나누고 오래된 것부터 둔다', () => {
    // given
    const builder = new SceneBuilder();
    builder.update(
      view(
        [session('a'), session('b')],
        [
          message('m1', 'a', 'b', { receivedAt: NOW, summary: '리뷰 부탁', sentAt: NOW - 50 }),
          message('m2', 'a', 'b', { sentAt: NOW - 40 }),
          message('m3', 'a', 'b', { reply: 'cannot_reply', receivedAt: NOW, sentAt: NOW - 30 }),
          message('m4', 'a', 'b', { reply: 'replied', receivedAt: NOW }),
          message('m5', 'a', 'b', { sendResult: 'failed' }),
        ],
      ),
      NOW,
    );
    // when
    const b = builder.scene(NOW).stations[1];
    // then
    expect(b?.notes).toEqual([
      { messageId: 'm1', fromName: 'a', summary: '리뷰 부탁', kind: 'awaiting', sentAt: NOW - 50 },
      { messageId: 'm2', fromName: 'a', summary: 'hi', kind: 'undelivered', sentAt: NOW - 40 },
      { messageId: 'm3', fromName: 'a', summary: 'hi', kind: 'cannot_reply', sentAt: NOW - 30 },
    ]);
  });

  it('답할 수 없는 쪽지는 CANNOT_REPLY_NOTE_MS가 지나면 치운다', () => {
    // given
    const builder = new SceneBuilder();
    const old = message('m1', 'a', 'b', { reply: 'cannot_reply', sentAt: NOW });
    builder.update(view([session('a'), session('b')], [old]), NOW);
    // then
    expect(builder.scene(NOW + CANNOT_REPLY_NOTE_MS - 1).stations[1]?.notes).toHaveLength(1);
    expect(builder.scene(NOW + CANNOT_REPLY_NOTE_MS).stations[1]?.notes).toEqual([]);
  });

  it('답을 기다리는 메시지는 양쪽 책상에 상대와 방향을 남긴다(중복 없이)', () => {
    // given
    const builder = new SceneBuilder();
    builder.update(
      view(
        [session('a'), session('b'), session('c')],
        [
          message('m1', 'a', 'b'),
          message('m2', 'a', 'b'),
          message('m3', 'c', 'a'),
          message('m4', 'a', 'c', { reply: 'replied' }),
          message('m5', 'a', 'zzz'),
        ],
      ),
      NOW,
    );
    // when
    const [a, b, c] = builder.scene(NOW).stations;
    // then
    expect(a?.links).toEqual([
      { peerId: 'b', direction: 'out' },
      { peerId: 'c', direction: 'in' },
    ]);
    expect(b?.links).toEqual([{ peerId: 'a', direction: 'in' }]);
    expect(c?.links).toEqual([{ peerId: 'a', direction: 'out' }]);
  });
});

describe('SceneBuilder ListAgents 둘러보기', () => {
  const listing = (at: number) =>
    session('a', { lastTool: { name: 'ListAgents', target: '' }, lastEventAt: at });

  it('새 ListAgents 호출이면 LOOK_AROUND_MS 동안 둘러본다', () => {
    // given
    const builder = new SceneBuilder();
    builder.update(view([session('a')]), NOW);
    // when
    builder.update(view([listing(NOW + 1)]), NOW + 1);
    // then
    expect(builder.scene(NOW + 1).stations[0]?.lookAroundUntil).toBe(NOW + 1 + LOOK_AROUND_MS);
    expect(builder.scene(NOW + 1 + LOOK_AROUND_MS).stations[0]?.lookAroundUntil).toBeNull();
  });

  it('같은 호출이 다시 와도(뷰 재전송) 다시 시작하지 않는다', () => {
    // given
    const builder = new SceneBuilder();
    builder.update(view([session('a')]), NOW);
    builder.update(view([listing(NOW + 1)]), NOW + 1);
    // when
    builder.update(view([listing(NOW + 1)]), NOW + 1000);
    // then
    expect(builder.scene(NOW + 1000).stations[0]?.lookAroundUntil).toBe(NOW + 1 + LOOK_AROUND_MS);
  });

  it('첫 뷰의 ListAgents는 연출하지 않는다', () => {
    // given
    const builder = new SceneBuilder();
    // when
    builder.update(view([listing(NOW)]), NOW);
    // then
    expect(builder.scene(NOW).stations[0]?.lookAroundUntil).toBeNull();
  });
});

describe('layoutScene', () => {
  const geometry: Geometry = {
    width: 320,
    scale: 4,
    cell: { width: 78, height: 74 },
    header: 44,
    footer: 14,
    margin: 4,
    minRows: 1,
  };
  const sceneOf = (n: number) => {
    const builder = new SceneBuilder();
    builder.update(view(Array.from({ length: n }, (_, i) => session(`s${i}`))), NOW);
    return builder.scene(NOW);
  };

  it('폭에 맞춰 열을 정하고 칸 격자를 가운데 둔다', () => {
    // when
    const layout = layoutScene(sceneOf(5), geometry);
    // then: (320-8)/78 = 4열, 남는 8px을 양쪽에 4px씩
    expect(layout.columns).toBe(4);
    expect(layout.placed.map((p) => [p.rect.x, p.rect.y])).toEqual([
      [4, 44],
      [82, 44],
      [160, 44],
      [238, 44],
      [4, 118],
    ]);
    expect(layout.height).toBe(44 + 2 * 74 + 14);
  });

  it('스테이션이 없어도 최소 행만큼 높이를 둔다', () => {
    // then
    expect(layoutScene(sceneOf(0), geometry).height).toBe(44 + 74 + 14);
  });

  it('좌표로 스테이션을 찾는다', () => {
    // given
    const layout = layoutScene(sceneOf(2), geometry);
    // then
    expect(stationAt(layout, 90, 50)?.station.id).toBe('s1');
    expect(stationAt(layout, 1, 50)).toBeNull();
    expect(stationAt(layout, 90, 10)).toBeNull();
  });
});

describe('SceneBuilder 오늘 완료 수', () => {
  const done = (id: string, at: number, kind: HistoryKind = 'done'): HistoryView => ({
    id,
    at,
    sessionId: 'a',
    name: 'api',
    kind,
    detail: '',
    waitedMs: null,
    to: null,
  });

  it('이력에서 오늘(현지 자정 이후) 완료만 센다', () => {
    // given
    const midnight = new Date(NOW).setHours(0, 0, 0, 0);
    const history = [
      done('1', midnight - 1),
      done('2', midnight),
      done('3', NOW - 1000),
      done('4', NOW - 500, 'failed'),
    ];
    // then
    expect(countDoneToday(history, NOW)).toBe(2);
  });

  it('요약에 오늘 완료 수가 들어간다', () => {
    // given
    const builder = new SceneBuilder();
    builder.update({ ...view([session('a', { status: 'done' })]), history: [done('1', NOW)] }, NOW);
    // then
    expect(builder.scene(NOW).summary.doneToday).toBe(1);
  });
});
