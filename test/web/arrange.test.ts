import { describe, expect, it } from 'vitest';
import type { SessionStatus } from '../../src/shared/view.js';
import {
  arrange,
  MAX_HIDDEN,
  pruneHidden,
  readHidden,
  readSort,
  type Arrangement,
} from '../../src/web/scene/arrange.js';
import { SceneBuilder } from '../../src/web/scene/builder.js';
import { message, NOW, session, view } from './view-fixtures.js';

const item = (id: string, name: string, status: SessionStatus) => ({ id, name, status });
const ITEMS = [
  item('1', 'web', 'working'),
  item('2', 'Api', 'done'),
  item('3', 'docs', 'needs_input'),
  item('4', 'api-2', 'failed'),
  item('5', 'zeta', 'needs_input'),
];
const ids = (list: { id: string }[]) => list.map((x) => x.id);
const with_ = (partial: Partial<Arrangement>): Arrangement => ({
  sort: 'arrival',
  hidden: new Set(),
  ...partial,
});

describe('정렬', () => {
  it.each([
    ['arrival', ['1', '2', '3', '4', '5']],
    ['name', ['2', '4', '3', '1', '5']],
    ['attention', ['3', '5', '4', '2', '1']],
  ] as const)('%s → %o (같은 순위는 들어온 순서)', (sort, expected) => {
    // then
    expect(ids(arrange(ITEMS, with_({ sort })))).toEqual(expected);
  });

  it('숨긴 세션은 빠진다', () => {
    // then
    expect(ids(arrange(ITEMS, with_({ sort: 'attention', hidden: new Set(['3', '1']) })))).toEqual([
      '5',
      '4',
      '2',
    ]);
  });

  it('원본 배열을 바꾸지 않는다', () => {
    // given
    const copy = [...ITEMS];
    // when
    arrange(ITEMS, with_({ sort: 'name' }));
    // then
    expect(ITEMS).toEqual(copy);
  });
});

describe('저장값 읽기', () => {
  it.each([
    [null, 'arrival'],
    ['name', 'name'],
    ['attention', 'attention'],
    ['random', 'arrival'],
  ] as const)('정렬 %o → %s', (stored, expected) => {
    // then
    expect(readSort(stored)).toBe(expected);
  });

  it.each([
    [null, []],
    ['', []],
    ['{broken', []],
    ['{"a":1}', []],
    ['["a", 1, null, "b"]', ['a', 'b']],
  ] as const)('숨김 %o → %o', (stored, expected) => {
    // then
    expect([...readHidden(stored)]).toEqual(expected);
  });

  it('숨김 목록은 최근 MAX_HIDDEN개까지만', () => {
    // given
    const many = JSON.stringify(Array.from({ length: MAX_HIDDEN + 5 }, (_, i) => `s${i}`));
    // when
    const hidden = readHidden(many);
    // then
    expect(hidden.size).toBe(MAX_HIDDEN);
    expect(hidden.has('s0')).toBe(false);
  });

  it('없어진 세션은 숨김 목록에서 지운다', () => {
    // then
    expect([...pruneHidden(new Set(['a', 'gone']), ['a', 'b'])]).toEqual(['a']);
  });
});

describe('장면 빌더의 정렬·숨기기', () => {
  it('숨긴 세션은 책상이 없지만 요약 개수에는 들어간다(입력 필요를 놓치지 않게)', () => {
    // given
    const builder = new SceneBuilder();
    builder.setArrangement(with_({ sort: 'attention', hidden: new Set(['b']) }));
    // when
    builder.update(
      view([
        session('a', { status: 'working' }),
        session('b', { status: 'needs_input' }),
        session('c', { status: 'failed' }),
      ]),
      NOW,
    );
    const scene = builder.scene(NOW);
    // then
    expect(ids(scene.stations)).toEqual(['c', 'a']);
    expect(scene.summary).toMatchObject({ total: 3, hidden: 1 });
    expect(scene.summary.counts.needs_input).toBe(1);
  });

  it('숨긴 세션이 받는 메시지는 문으로 들어간다', () => {
    // given
    const builder = new SceneBuilder();
    builder.setArrangement(with_({ hidden: new Set(['b']) }));
    const sessions = [session('a'), session('b')];
    builder.update(view(sessions), NOW);
    // when
    builder.update(view(sessions, [message('m1', 'a', 'b')]), NOW);
    // then
    expect(builder.scene(NOW).flights).toEqual([
      expect.objectContaining({ fromId: 'a', toId: null }),
    ]);
  });
});
