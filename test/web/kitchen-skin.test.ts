import { beforeEach, describe, expect, it } from 'vitest';
import { summarize } from '../../src/web/scene/builder.js';
import { setLocale } from '../../src/web/i18n.js';
import { contrastRatio } from '../../src/web/palette.js';
import { layoutScene } from '../../src/web/scene/layout.js';
import type { FlightModel, NoteKind, NoteModel, StationModel } from '../../src/web/scene/model.js';
import {
  boardItems,
  cookingLabel,
  cookingVerb,
  kitchenSkin,
  RAIL_Y,
  railPoint,
} from '../../src/web/skins/kitchen/index.js';
import { KITCHEN_THEMES, textPairs } from '../../src/web/skins/kitchen/theme.js';
import { RecordingPainter } from './recording-painter.js';

const NOW = 1_800_000_000_000;

function station(overrides: Partial<StationModel> = {}): StationModel {
  return {
    id: 's1',
    name: 'api',
    cwd: null,
    status: 'working',
    activity: '',
    tool: null,
    error: null,
    waitLevel: 'none',
    waitedMs: 0,
    waitRatio: 0,
    helpers: [],
    unanswered: 0,
    notes: [],
    links: [],
    vanished: false,
    lookAroundUntil: null,
    ...overrides,
  };
}

function draw(s: StationModel, t = 0.2): RecordingPainter {
  const scene = { stations: [s], flights: [], summary: summarize([s]) };
  const [placed] = layoutScene(scene, kitchenSkin.geometry).placed;
  const painter = new RecordingPainter();
  if (placed) kitchenSkin.drawStation(painter, placed, { t, now: NOW });
  return painter;
}

describe('주방 스킨', () => {
  beforeEach(() => setLocale('ko'));

  it.each(Object.values(KITCHEN_THEMES))('$id 테마 글자 대비가 모두 4.5:1 이상', (theme) => {
    // then
    for (const [name, fg, bg] of textPairs(theme)) {
      expect(contrastRatio(fg, bg), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each([
    ['Bash', '볶는 중'],
    ['PowerShell', '볶는 중'],
    ['Edit', '손질 중'],
    ['Write', '손질 중'],
    ['Read', '재료 확인'],
    ['Grep', '재료 확인'],
    ['WebFetch', '장보는 중'],
    ['Agent', '보조 호출'],
    ['SendMessage', '주문 전달'],
    ['TodoWrite', '메뉴 정리'],
    ['mcp__github__create_issue', '조리 중'],
    ['toString', '조리 중'],
  ])('도구 %s → 조리 동사 %s', (tool, verb) => {
    // then
    expect(cookingVerb(tool)).toBe(verb);
  });

  it('작업 중 말풍선: 대상이 있으면 "동사 · 대상", 없으면 "도구 동사"', () => {
    // then
    expect(cookingLabel({ name: 'Edit', target: 'src/core/reduce.ts' })).toBe(
      '손질 중 · reduce.ts',
    );
    expect(cookingLabel({ name: 'Bash', target: '' })).toBe('Bash 볶는 중');
    expect(cookingLabel(null)).toBe('');
  });

  it('영어 동사', () => {
    // given
    setLocale('en');
    // then
    expect(cookingLabel({ name: 'Bash', target: 'npm test' })).toBe('Sautéing · npm test');
  });

  it('입구 보드는 주방 말로, 호출을 맨 앞에', () => {
    // given
    const stations = [
      station({ id: 'a', status: 'working' }),
      station({ id: 'b', status: 'needs_input' }),
      station({ id: 'c', status: 'working' }),
    ];
    // then
    expect(boardItems(summarize(stations)).map((i) => i.label)).toEqual(['호출 1', '조리 중 2']);
  });

  it('작업 중에만 화구 불꽃(주황)이 켜지고, 사라진 세션은 셰프 없이 불만 켜져 있다', () => {
    // given
    const flame = KITCHEN_THEMES.day.effects.flame as readonly string[];
    const lit = (s: StationModel) => draw(s).rects.some((r) => flame.includes(r.color));
    // then
    expect(lit(station({ status: 'working' }))).toBe(true);
    expect(lit(station({ status: 'idle' }))).toBe(false);
    expect(lit(station({ status: 'ended', vanished: true }))).toBe(true);
    expect(lit(station({ status: 'ended' }))).toBe(false);
  });

  it('입력 필요면 벨이 빨갛게 깜빡이고, 아주 오래 기다리면 접시가 식는다', () => {
    // given
    const day = KITCHEN_THEMES.day.effects;
    const colors = (s: StationModel, t: number) => draw(s, t).rects.map((r) => r.color);
    const waiting = station({ status: 'needs_input' });
    const cold = station({ status: 'needs_input', waitLevel: 'very_long', waitRatio: 1 });
    // then
    expect([0, 0.3].some((t) => colors(waiting, t).includes(day.bellAlert))).toBe(true);
    expect(colors(waiting, 0)).toContain(day.plate);
    expect(colors(cold, 0)).toContain(day.plateCold);
    expect(colors(cold, 0)).not.toContain(day.plate);
  });

  it('심사대에 오늘 완료 수와 접시(최대 5개)를 보인다', () => {
    // given
    const summary = (doneToday: number) => ({ ...summarize([]), doneToday });
    const draw = (doneToday: number) => {
      const painter = new RecordingPainter();
      const layout = layoutScene(
        { stations: [], flights: [], summary: summary(doneToday) },
        kitchenSkin.geometry,
      );
      kitchenSkin.drawSummary(painter, summary(doneToday), layout, { t: 0, now: NOW });
      return painter;
    };
    const plates = (p: RecordingPainter) =>
      p.rects.filter((r) => r.color === KITCHEN_THEMES.day.effects.plate).length;
    // then
    expect(draw(3).texts.map((x) => x.value)).toContain('심사 3');
    expect(plates(draw(3))).toBe(3);
    expect(plates(draw(12))).toBe(5);
    expect(plates(draw(0))).toBe(0);
    setLocale('en');
    expect(draw(2).texts.map((x) => x.value)).toContain('Judged 2');
  });

  describe('티켓 레일', () => {
    const from = { x: 39, y: 70 };
    const to = { x: 195, y: 146 };

    it('티켓은 출발 조리대에서 레일로 올라가 가로로 미끄러진 뒤 받는 조리대로 내려온다', () => {
      // then
      expect(railPoint(from, to, 0)).toEqual(from);
      expect(railPoint(from, to, 1)).toEqual(to);
      // 경로 길이 = 올라감 50 + 가로 156 + 내려옴 126 = 332
      expectPoint(railPoint(from, to, 25 / 332), { x: 39, y: 70 - 25 });
      expectPoint(railPoint(from, to, (50 + 78) / 332), { x: 39 + 78, y: RAIL_Y });
      expectPoint(railPoint(from, to, (50 + 156 + 63) / 332), { x: 195, y: RAIL_Y + 63 });
    });

    it('범위 밖 진행률은 양 끝으로 자르고, 같은 점이면 그 점에 머문다', () => {
      // then
      expect(railPoint(from, to, -1)).toEqual(from);
      expect(railPoint(from, to, 2)).toEqual(to);
      const door = { x: 266, y: RAIL_Y };
      expect(railPoint(door, door, 0.5)).toEqual(door);
    });

    it('레일 위를 지나는 동안 티켓은 레일 높이에 걸려 있다', () => {
      // given
      const painter = new RecordingPainter();
      const progress = (50 + 78) / 332;
      // when
      kitchenSkin.drawMessage(painter, flight(), from, to, progress);
      // then
      const paper = painter.rects.filter((r) => r.color === KITCHEN_THEMES.day.ticket.paper);
      expect(paper.length).toBeGreaterThan(0);
      expect(Math.min(...paper.map((r) => r.y))).toBeGreaterThanOrEqual(RAIL_Y);
      expect(Math.min(...paper.map((r) => r.y))).toBeLessThanOrEqual(RAIL_Y + 2);
    });

    it('답장은 다른 색 티켓, 전송 실패는 레일 중간에서 찢어져 떨어진다', () => {
      // given
      const day = KITCHEN_THEMES.day.ticket;
      const colors = (f: FlightModel, progress: number) => {
        const painter = new RecordingPainter();
        kitchenSkin.drawMessage(painter, f, from, to, progress);
        return painter.rects;
      };
      // then
      expect(colors(flight({ kind: 'reply' }), 0.5).map((r) => r.color)).toContain(day.reply);
      expect(colors(flight({ failed: true }), 0.3).map((r) => r.color)).not.toContain(day.failed);
      const torn = colors(flight({ failed: true }), 0.9).filter((r) => r.color === day.failed);
      // 찢어진 두 조각이 따로 그려진다
      expect(new Set(torn.map((r) => r.x)).size).toBeGreaterThan(1);
    });

    it('받은 티켓은 조리대 위 작은 레일에 최근 3장까지 꽂히고, 답할 일이 있는 수를 배지로 보인다', () => {
      // given
      const day = KITCHEN_THEMES.day;
      const notes = [
        note('a1', 'awaiting'),
        note('a2', 'awaiting'),
        note('u', 'undelivered'),
        note('a3', 'awaiting'),
        note('c', 'cannot_reply'),
      ];
      // when
      const painter = draw(station({ status: 'idle', notes }));
      // then
      const pinned = painter.rects.filter((r) =>
        [
          day.tickets.awaiting.fill,
          day.tickets.undelivered.fill,
          day.tickets.cannot_reply.fill,
        ].includes(r.color),
      );
      expect(pinned.map((r) => r.color)).toContain(day.tickets.cannot_reply.fill);
      expect(painter.texts.map((x) => x.value)).toContain('4');
    });

    it('답할 수 없는 티켓만 있으면 바랜 티켓만 보이고 배지는 없다', () => {
      // when
      const painter = draw(station({ status: 'idle', notes: [note('c', 'cannot_reply')] }));
      // then
      const colors = painter.rects.map((r) => r.color);
      expect(colors).toContain(KITCHEN_THEMES.day.tickets.cannot_reply.fill);
      expect(colors).not.toContain(KITCHEN_THEMES.day.badge.bg);
    });
  });
});

function expectPoint(actual: { x: number; y: number }, expected: { x: number; y: number }) {
  expect(actual.x).toBeCloseTo(expected.x);
  expect(actual.y).toBeCloseTo(expected.y);
}

function flight(overrides: Partial<FlightModel> = {}): FlightModel {
  return {
    messageId: 'm1',
    fromId: 'a',
    toId: 'b',
    kind: 'send',
    failed: false,
    startedAt: NOW,
    durationMs: 1000,
    ...overrides,
  };
}

function note(messageId: string, kind: NoteKind): NoteModel {
  return { messageId, fromName: 'web', summary: 'ping', kind, sentAt: NOW };
}
