// 렌더러와 스킨 교체: 스킨을 바꿔도 장면(상태·비행·연출)은 그대로고 그리는 방식만 바뀐다.
import { describe, expect, it } from 'vitest';
import type { OfficeView, SessionView } from '../../src/shared/view.js';
import { STATUS_CHIPS } from '../../src/web/palette.js';
import { renderScene } from '../../src/web/render/renderer.js';
import { SceneBuilder } from '../../src/web/scene/builder.js';
import type { Geometry } from '../../src/web/scene/layout.js';
import type { Skin, SkinId } from '../../src/web/skins/types.js';
import { RecordingPainter } from './recording-painter.js';

const NOW = 1_800_000_000_000;

/** 그리기 호출만 기록하는 가짜 스킨 */
function fakeSkin(id: SkinId, cellWidth: number): Skin & { calls: string[] } {
  const calls: string[] = [];
  const geometry: Geometry = {
    width: 320,
    scale: 4,
    cell: { width: cellWidth, height: 50 },
    header: 20,
    footer: 10,
    margin: 0,
    minRows: 1,
  };
  return {
    id,
    label: id,
    geometry,
    chips: STATUS_CHIPS,
    messageAnchor: { x: 5, y: 5 },
    doorAnchor: { x: 999, y: 0 },
    calls,
    drawBackground: () => calls.push('background'),
    drawStation: (_p, placed) => calls.push(`station:${placed.station.id}@${placed.rect.x}`),
    drawHelper: (_p, helper, index) => calls.push(`helper:${helper.id}#${index}`),
    drawMessage: (_p, flight, from, to, progress) =>
      calls.push(`message:${flight.messageId} ${from.x}->${to.x} ${progress.toFixed(2)}`),
    drawLink: (_p, from, to, direction) => calls.push(`link:${direction} ${from.x}->${to.x}`),
    drawSummary: (_p, summary) => calls.push(`summary:${summary.total}`),
  };
}

function session(id: string, overrides: Partial<SessionView> = {}): SessionView {
  return {
    id,
    name: id,
    cwd: null,
    status: 'working',
    needsInputSince: null,
    lastPrompt: null,
    lastTool: null,
    pending: null,
    error: null,
    endedReason: null,
    backgroundRunning: 0,
    subagents: [],
    unanswered: 0,
    lastEventAt: null,
    open: { action: 'focus', reason: null },
    ...overrides,
  };
}

function views(): [OfficeView, OfficeView] {
  const sessions = [
    session('a', {
      subagents: [
        { id: 'x', type: 'Explore', status: 'running', lastTool: null, needsInput: false },
      ],
    }),
    session('b'),
  ];
  const first: OfficeView = {
    generatedAt: NOW,
    sessions,
    messages: [],
    history: [],
    resumable: [],
  };
  const second: OfficeView = {
    generatedAt: NOW,
    sessions,
    history: [],
    resumable: [],
    messages: [
      {
        id: 'm1',
        from: { sessionId: 'a', name: 'a' },
        to: { sessionId: 'b', name: 'b' },
        summary: '',
        preview: '',
        sentAt: NOW,
        receivedAt: null,
        sendResult: 'sent',
        failReason: null,
        reply: 'awaiting',
      },
    ],
  };
  return [first, second];
}

describe('renderScene', () => {
  it('배경 → 스테이션·보조 → 메시지 → 요약 순서로 그린다', () => {
    // given
    const builder = new SceneBuilder();
    const [first, second] = views();
    builder.update(first, NOW);
    builder.update(second, NOW);
    const skin = fakeSkin('office', 100);
    // when
    renderScene(new RecordingPainter(), skin, builder.scene(NOW + 800), { t: 0, now: NOW + 800 });
    // then
    expect(skin.calls).toEqual([
      'background',
      'station:a@10',
      'helper:x#0',
      'station:b@110',
      'message:m1 15->115 0.50',
      'summary:2',
    ]);
  });

  it('화면에 없는 상대는 문에서 출발하고, 차례를 기다리는 비행은 아직 그리지 않는다', () => {
    // given: b는 화면 밖, 두 통이 한꺼번에 옴
    const builder = new SceneBuilder();
    const [first, second] = views();
    const onlyA = { ...first, sessions: first.sessions.slice(0, 1) };
    builder.update(onlyA, NOW);
    const m1 = second.messages[0]!;
    const incoming = {
      ...m1,
      id: 'm2',
      from: { sessionId: 'zzz', name: 'zzz' },
      to: { sessionId: 'a', name: 'a' },
    };
    builder.update({ ...onlyA, messages: [m1, incoming] }, NOW);
    const skin = fakeSkin('office', 100);
    // when: 첫 비행이 절반쯤 날았을 때(둘째는 FLIGHT_STAGGER_MS 뒤 출발)
    renderScene(new RecordingPainter(), skin, builder.scene(NOW + 300), { t: 0, now: NOW + 300 });
    // then
    expect(skin.calls.filter((c) => c.startsWith('message'))).toEqual(['message:m1 15->999 0.19']);
  });

  it('포커스된 책상의 답 대기 연결선만, 보낸 쪽에서 받은 쪽으로 그린다', () => {
    // given: a→b 메시지가 답을 기다림
    const builder = new SceneBuilder();
    const [, second] = views();
    builder.update(second, NOW);
    const skin = fakeSkin('office', 100);
    const scene = builder.scene(NOW);
    // when
    renderScene(new RecordingPainter(), skin, scene, { t: 0, now: NOW });
    renderScene(new RecordingPainter(), skin, scene, { t: 0, now: NOW, focusId: 'b' });
    // then: 포커스가 없을 때는 그리지 않고, b에 포커스면 a(15) → b(115)
    expect(skin.calls.filter((c) => c.startsWith('link'))).toEqual(['link:in 15->115']);
  });

  it('스킨을 바꿔도 장면은 그대로고 배치·그리기만 바뀐다', () => {
    // given: 오피스로 그리던 중 메시지가 날아가는 상태
    const builder = new SceneBuilder();
    const [first, second] = views();
    builder.update(first, NOW);
    builder.update(second, NOW);
    const office = fakeSkin('office', 100);
    const kitchen = fakeSkin('kitchen', 150);
    const before = builder.scene(NOW + 400);
    renderScene(new RecordingPainter(), office, before, { t: 0, now: NOW + 400 });
    // when: 같은 builder로 주방 스킨을 그린다
    const after = builder.scene(NOW + 800);
    renderScene(new RecordingPainter(), kitchen, after, { t: 0, now: NOW + 800 });
    // then
    expect(after.stations).toEqual(before.stations);
    expect(after.flights).toEqual(before.flights);
    expect(kitchen.calls).toContain('message:m1 15->165 0.50');
    expect(kitchen.calls).toContain('station:b@160');
  });
});
