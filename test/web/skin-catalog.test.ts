import { describe, expect, it } from 'vitest';
import { renderScene } from '../../src/web/render/renderer.js';
import { FLIGHT_MS, SceneBuilder } from '../../src/web/scene/builder.js';
import { createSkin, readSkin, SKIN_CATALOG, type SkinEntry } from '../../src/web/skin-catalog.js';
import { officeSkin } from '../../src/web/skins/office/index.js';
import type { Skin } from '../../src/web/skins/types.js';
import { RecordingPainter } from './recording-painter.js';
import { message, NOW, session, view } from './view-fixtures.js';

/** 메시지 진행률만 기록하는 가짜 스킨(오피스 배치를 빌려 쓴다) */
function fakeSkin(id: 'office' | 'kitchen', log: [string, number][]): Skin {
  return {
    ...officeSkin,
    id,
    drawBackground: () => undefined,
    drawStation: () => undefined,
    drawHelper: () => undefined,
    drawLink: () => undefined,
    drawSummary: () => undefined,
    drawMessage: (_p, flight, _from, _to, progress) =>
      log.push([`${id}:${flight.messageId}`, progress]),
  };
}

describe('스킨 목록', () => {
  const catalog: SkinEntry[] = [
    { id: 'office', photo: true, create: () => officeSkin },
    { id: 'kitchen', photo: false, create: () => ({ ...officeSkin, id: 'kitchen' }) },
  ];

  it.each([
    [null, 'office'],
    ['kitchen', 'kitchen'],
    ['office', 'office'],
    ['gone', 'office'],
  ] as const)('저장값 %o → %s', (stored, expected) => {
    // then
    expect(readSkin(stored, catalog)).toBe(expected);
  });

  it('목록에 오피스가 있고 주간·야간 모두 만들 수 있다', () => {
    // when
    const day = createSkin('office', 'day');
    const night = createSkin('office', 'night');
    // then
    expect(SKIN_CATALOG.map((e) => e.id)).toContain('office');
    expect(day.id).toBe('office');
    expect(night).not.toBe(day);
  });

  it('스킨을 바꿔도 날아가던 메시지를 같은 진행률에서 이어 그린다(장면은 스킨 밖에 있다)', () => {
    // given: a→b 메시지가 출발했다
    const builder = new SceneBuilder();
    const sessions = [session('a'), session('b')];
    builder.update(view(sessions), NOW);
    builder.update(view(sessions, [message('m1', 'a', 'b')]), NOW);
    const log: [string, number][] = [];
    const half = NOW + FLIGHT_MS / 2;
    // when: 절반쯤 왔을 때 오피스 → 주방으로 바꾼다
    renderScene(
      new RecordingPainter(),
      fakeSkin('office', log),
      builder.scene(NOW + FLIGHT_MS / 4),
      {
        t: 0,
        now: NOW + FLIGHT_MS / 4,
      },
    );
    renderScene(new RecordingPainter(), fakeSkin('kitchen', log), builder.scene(half), {
      t: 0,
      now: half,
    });
    // then
    expect(log).toEqual([
      ['office:m1', 0.25],
      ['kitchen:m1', 0.5],
    ]);
  });
});
