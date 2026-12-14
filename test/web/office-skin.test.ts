import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SESSION_STATUSES, type SessionStatus } from '../../src/shared/view.js';
import { contrastRatio } from '../../src/web/palette.js';
import { renderScene } from '../../src/web/render/renderer.js';
import { layoutScene, type PlacedStation } from '../../src/web/scene/layout.js';
import { summarize } from '../../src/web/scene/builder.js';
import type { NoteKind, NoteModel, SceneModel, StationModel } from '../../src/web/scene/model.js';
import { setLocale } from '../../src/web/i18n.js';
import {
  actionableNotes,
  fitText,
  hudItems,
  LINK_COLORS,
  createOfficeSkin,
  officeSkin,
  shortTool,
} from '../../src/web/skins/office/index.js';
import { createKitchenSkin } from '../../src/web/skins/kitchen/index.js';
import { KITCHEN_THEMES } from '../../src/web/skins/kitchen/theme.js';
import { personPalette } from '../../src/web/skins/office/sprites.js';
import { OFFICE_THEMES, textPairs } from '../../src/web/skins/office/theme.js';
import type { Skin } from '../../src/web/skins/types.js';
import { RecordingPainter } from './recording-painter.js';

const NOW = 1_800_000_000_000;
// 모든 스킨이 지켜야 할 공통 규칙(칸 안에 그림, 대비, 전체 장면)은 아래 describe.each로 함께 검사한다
const SKINS: [string, Skin][] = [
  ...Object.values(OFFICE_THEMES).map((theme): [string, Skin] => [
    `office/${theme.id}`,
    createOfficeSkin(theme),
  ]),
  ...Object.values(KITCHEN_THEMES).map((theme): [string, Skin] => [
    `kitchen/${theme.id}`,
    createKitchenSkin(theme),
  ]),
];

function station(
  id: string,
  status: SessionStatus,
  overrides: Partial<StationModel> = {},
): StationModel {
  return {
    id,
    name: id,
    cwd: null,
    status,
    activity: '작업 중',
    tool: null,
    error: null,
    waitLevel: status === 'needs_input' ? 'normal' : 'none',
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

function sceneOf(stations: StationModel[]): SceneModel {
  return { stations, flights: [], summary: summarize(stations) };
}

function note(id: string, kind: NoteKind): NoteModel {
  return { messageId: id, fromName: 'x', summary: '', kind, sentAt: NOW };
}

/** 모든 상태·연출 조합 */
function variants(): StationModel[] {
  const helpers = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: `h${i}`,
      type: 'Explore',
      needsInput: i === 1,
      tool: null,
    }));
  return [
    ...SESSION_STATUSES.map((s) => station(`s-${s}`, s)),
    station('wait-long', 'needs_input', { waitLevel: 'long', waitedMs: 40 * 60_000 }),
    station('wait-very', 'needs_input', { waitLevel: 'very_long', waitedMs: 3 * 3_600_000 }),
    station('vanished', 'ended', { vanished: true }),
    station('look', 'working', { lookAroundUntil: NOW + 1000 }),
    station('notes', 'working', {
      unanswered: 120,
      notes: [
        ...Array.from({ length: 118 }, (_, i) => note(`a${i}`, 'awaiting')),
        note('u', 'undelivered'),
        note('c', 'cannot_reply'),
      ],
    }),
    station('cannot-only', 'idle', { notes: [note('c', 'cannot_reply')] }),
    station('helpers', 'working', { helpers: helpers(5) }),
    station('long-name', 'idle', {
      name: '아주 긴 세션 이름이 이름표 폭을 훌쩍 넘어가는 경우를 확인한다',
    }),
  ];
}

describe.each(SKINS)('%s 스킨', (_id, skin) => {
  it('상태 칩 명도 대비가 모두 4.5:1 이상', () => {
    // then
    for (const status of SESSION_STATUSES) {
      const chip = skin.chips[status];
      expect(contrastRatio(chip.fg, chip.bg), status).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('모든 상태·연출에서 스테이션 그림이 자기 칸을 벗어나지 않는다', () => {
    // given
    const scene = sceneOf(variants());
    const layout = layoutScene(scene, skin.geometry);
    // when / then: 애니메이션 시각을 바꿔 가며 확인
    for (const t of [0, 0.13, 0.37, 0.5, 0.71, 1.2, 2.9]) {
      for (const placed of layout.placed) {
        const painter = new RecordingPainter();
        skin.drawStation(painter, placed, { t, now: NOW });
        placed.station.helpers.forEach((h, i) =>
          skin.drawHelper(painter, h, i, placed, { t, now: NOW }),
        );
        expectInside(painter, placed, `${placed.station.id} t=${t}`);
      }
    }
  });

  it('배경·요약까지 전체 장면을 오류 없이 그린다(스프라이트 팔레트 누락 없음)', () => {
    // given
    const scene: SceneModel = {
      ...sceneOf(variants()),
      flights: [
        {
          messageId: 'm',
          fromId: 's-working',
          toId: 'notes',
          kind: 'send',
          failed: false,
          startedAt: NOW,
          durationMs: 1600,
        },
        {
          messageId: 'r',
          fromId: 'notes',
          toId: 's-working',
          kind: 'reply',
          failed: true,
          startedAt: NOW,
          durationMs: 1600,
        },
      ],
    };
    // when
    const painter = new RecordingPainter();
    const layout = renderScene(painter, skin, scene, { t: 1, now: NOW + 1200 });
    // then
    expect(painter.rects.length).toBeGreaterThan(100);
    expect(layout.height).toBeGreaterThan(skin.geometry.header + skin.geometry.footer);
  });
});

function expectInside(painter: RecordingPainter, placed: PlacedStation, label: string): void {
  const { x, y, width, height } = placed.rect;
  for (const r of painter.rects) {
    expect(
      r.x >= x && r.y >= y && r.x + r.w <= x + width && r.y + r.h <= y + height,
      `${label} rect ${JSON.stringify(r)}`,
    ).toBe(true);
  }
  for (const text of painter.texts) {
    const half = painter.measure(text.value, text.style) / 2;
    const left = text.style.align === 'left' ? text.x : text.x - half;
    const right = text.style.align === 'left' ? text.x + half * 2 : text.x + half;
    expect(
      left >= x && right <= x + width && text.y >= y && text.y <= y + height,
      `${label} text "${text.value}"`,
    ).toBe(true);
  }
}

describe('오피스 스킨 세부', () => {
  it('같은 세션은 언제나 같은 색, 세션마다 색이 갈린다', () => {
    // then
    expect(personPalette('abc')).toEqual(personPalette('abc'));
    const shirts = new Set(
      Array.from({ length: 20 }, (_, i) => personPalette(`session-${i}`)['B']),
    );
    expect(shirts.size).toBeGreaterThan(3);
  });

  it('긴 이름은 폭에 맞게 자르고 말줄임표를 붙인다', () => {
    // given
    const painter = new RecordingPainter();
    const style = { size: 5, color: '#000' };
    // when
    const fitted = fitText(painter, '가나다라마바사아자차카타파하', 30, style);
    // then
    expect(fitted.endsWith('…')).toBe(true);
    expect(painter.measure(fitted, style)).toBeLessThanOrEqual(30);
    expect(fitText(painter, '짧음', 30, style)).toBe('짧음');
  });

  it('입력 대기가 1분 넘으면 이름표에 대기 시간을 붙이고 승인할 대상을 말풍선에 띄운다', () => {
    // given
    const painter = new RecordingPainter();
    const s = station('infra', 'needs_input', {
      waitedMs: 12 * 60_000,
      tool: { name: 'Bash', target: 'terraform apply' },
    });
    const layout = layoutScene(sceneOf([s]), officeSkin.geometry);
    // when
    officeSkin.drawStation(painter, layout.placed[0] as PlacedStation, { t: 0, now: NOW });
    // then
    const texts = painter.texts.map((t) => t.value);
    expect(texts).toContain('infra · 12분');
    expect(texts).toContain('! 승인: terraform apply');
  });

  it('말풍선은 할 말이 있을 때만: 대기·도구 없는 작업 중에는 말풍선 글자가 없다', () => {
    // given
    const painter = new RecordingPainter();
    const layout = layoutScene(
      sceneOf([station('a', 'working'), station('b', 'idle')]),
      officeSkin.geometry,
    );
    // when
    for (const placed of layout.placed) officeSkin.drawStation(painter, placed, { t: 0, now: NOW });
    // then: 이름표 2개와 졸음 z만(b는 말풍선 다음 이름표)
    expect(painter.texts.map((t) => t.value)).toEqual(['a', 'z', 'b']);
  });

  it('도구는 짧게: 경로는 파일 이름만', () => {
    // then
    expect(shortTool({ name: 'Edit', target: 'src/auth/login.ts' })).toBe('Edit login.ts');
    expect(shortTool({ name: 'Bash', target: 'npm test' })).toBe('Bash npm test');
    expect(shortTool({ name: 'Glob', target: '' })).toBe('Glob');
    expect(shortTool(null)).toBe('');
  });

  it('보조가 2명을 넘으면 +N으로 줄인다', () => {
    // given
    const painter = new RecordingPainter();
    const s = station('a', 'working', {
      helpers: Array.from({ length: 4 }, (_, i) => ({
        id: `h${i}`,
        type: '',
        needsInput: false,
        tool: null,
      })),
    });
    const placed = layoutScene(sceneOf([s]), officeSkin.geometry).placed[0] as PlacedStation;
    // when
    s.helpers.forEach((h, i) => officeSkin.drawHelper(painter, h, i, placed, { t: 0, now: NOW }));
    // then
    expect(painter.texts.map((t) => t.value)).toEqual(['+2']);
  });

  it('HUD: 입력 필요를 맨 앞에, 0인 상태는 뺀다', () => {
    // given
    const summary = summarize([
      station('a', 'working'),
      station('b', 'working'),
      station('c', 'needs_input'),
    ]);
    // then
    expect(hudItems(summary).map((i) => i.label)).toEqual(['입력 필요 1', '작업 중 2']);
    expect(hudItems(summarize([]))).toEqual([]);
  });

  it('쪽지 배지는 답해야 할 것(답 대기+도착 전)만 센다', () => {
    // given
    const mixed = station('m', 'working', {
      notes: [note('a', 'awaiting'), note('u', 'undelivered'), note('c', 'cannot_reply')],
    });
    const faded = station('f', 'idle', { notes: [note('c', 'cannot_reply')] });
    const painter = new RecordingPainter();
    const layout = layoutScene(sceneOf([mixed, faded]), officeSkin.geometry);
    // when
    for (const placed of layout.placed) officeSkin.drawStation(painter, placed, { t: 0, now: NOW });
    // then
    expect(actionableNotes(mixed)).toBe(2);
    expect(painter.texts.map((t) => t.value)).toEqual(['2', 'm', 'z', 'f']);
  });

  it('연결선은 두 점 사이에 방향별 색으로 그리고 받는 쪽 끝에 표시를 둔다', () => {
    // given
    const painter = new RecordingPainter();
    // when
    officeSkin.drawLink(painter, { x: 10, y: 60 }, { x: 110, y: 60 }, 'in', { t: 0, now: NOW });
    // then
    const dots = painter.rects.filter((r) => r.color === LINK_COLORS.in && r.w === 2);
    expect(dots.length).toBeGreaterThan(15);
    for (const r of painter.rects) {
      expect(r.x).toBeGreaterThanOrEqual(9);
      expect(r.x + r.w).toBeLessThanOrEqual(113);
    }
  });

  it('언어를 바꾸면 HUD·말풍선 문구도 바뀐다', () => {
    // given
    setLocale('en');
    try {
      // then
      expect(hudItems(summarize([station('c', 'needs_input')])).map((i) => i.label)).toEqual([
        'Needs you 1',
      ]);
    } finally {
      setLocale('ko');
    }
  });

  it.each(
    Object.values(OFFICE_THEMES).flatMap((theme) =>
      textPairs(theme).map(([name, fg, bg]) => [`${theme.id} ${name}`, fg, bg]),
    ),
  )('%s 글자 대비 4.5:1 이상', (_name, fg, bg) => {
    // then
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
});

// 골든: 그림이 리팩터링 전후로 한 픽셀도 달라지지 않는지 고정한다(전체 장면·비행·연결선).
function goldenHash(skin: Skin): string {
  setLocale('ko');
  const base = sceneOf(variants());
  const scene: SceneModel = {
    ...base,
    summary: { ...base.summary, doneToday: 3 },
    flights: [
      {
        messageId: 'm',
        fromId: 's-working',
        toId: null,
        kind: 'send',
        failed: false,
        startedAt: NOW,
        durationMs: 1600,
      },
      {
        messageId: 'r',
        fromId: 'notes',
        toId: 's-working',
        kind: 'reply',
        failed: true,
        startedAt: NOW,
        durationMs: 1600,
      },
    ],
  };
  const calls: string[] = [];
  for (const t of [0, 0.5, 1.3]) {
    const painter = new RecordingPainter();
    renderScene(painter, skin, scene, { t, now: NOW + 1200, focusId: 'notes' });
    skin.drawLink(painter, { x: 10, y: 60 }, { x: 110, y: 60 }, 'out', { t, now: NOW });
    calls.push(
      ...painter.rects.map((r) => `${r.x},${r.y},${r.w},${r.h},${r.color},${r.alpha}`),
      ...painter.texts.map((x) => `${x.value}|${x.x}|${x.y}|${JSON.stringify(x.style)}|${x.alpha}`),
    );
  }
  expect(calls.length).toBeGreaterThan(1000);
  return createHash('sha256').update(calls.join('\n')).digest('hex');
}

describe('오피스 주간 그림 골든', () => {
  it('전체 장면·연결선의 그리기 호출이 스냅샷과 같다', () => {
    // then
    expect(goldenHash(officeSkin)).toMatchSnapshot();
  });
});

describe('주방 그림 골든', () => {
  it.each(Object.values(KITCHEN_THEMES))(
    '$id 테마 전체 장면의 그리기 호출이 스냅샷과 같다',
    (theme) => {
      // then
      expect(goldenHash(createKitchenSkin(theme))).toMatchSnapshot();
    },
  );
});

describe('배경 사진 위 오피스', () => {
  it.each(Object.values(OFFICE_THEMES))(
    '$id 테마: 사진 위 그리기 호출이 스냅샷과 같고, 사진 없는 그림과 다르다',
    (theme) => {
      // when
      const withPhoto = goldenHash(createOfficeSkin(theme, { photo: true }));
      // then
      expect(withPhoto).not.toBe(goldenHash(createOfficeSkin(theme)));
      expect(withPhoto).toMatchSnapshot();
    },
  );

  it('벽·바닥은 비치게 칠하고 바닥 줄눈은 그리지 않는다', () => {
    // given
    const theme = OFFICE_THEMES.day;
    const layout = layoutScene(sceneOf(variants()), officeSkin.geometry);
    const plain = new RecordingPainter();
    const photo = new RecordingPainter();
    // when
    createOfficeSkin(theme).drawBackground(plain, layout, { t: 0, now: NOW });
    createOfficeSkin(theme, { photo: true }).drawBackground(photo, layout, { t: 0, now: NOW });
    // then
    const seams = (p: RecordingPainter) => p.rects.filter((r) => r.color === theme.floor.seam);
    expect(seams(plain).length).toBeGreaterThan(0);
    expect(seams(photo)).toHaveLength(0);
    const wall = photo.rects.find((r) => r.color === theme.wall.plaster);
    expect(wall?.alpha).toBeLessThan(1);
    const floor = photo.rects.find((r) => r.color === theme.floor.plankA);
    expect(floor?.alpha).toBeLessThan(1);
    // 가구(문)는 그대로 불투명
    expect(photo.rects.find((r) => r.color === theme.decor.door)?.alpha).toBe(1);
  });
});
