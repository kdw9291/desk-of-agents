import { beforeEach, describe, expect, it } from 'vitest';
import type { HistoryKind, HistoryView } from '../../src/shared/view.js';
import {
  ALL_SESSIONS,
  clockText,
  endReasonText,
  historyPage,
  historyRows,
  historySessions,
  historyText,
  HISTORY_PAGE_SIZE,
  resumeRowIds,
} from '../../src/web/history.js';
import { setLocale } from '../../src/web/i18n.js';
import { NOW } from './view-fixtures.js';

function entry(id: number, kind: HistoryKind, overrides: Partial<HistoryView> = {}): HistoryView {
  return {
    id: String(id),
    at: NOW,
    sessionId: 's1',
    name: 'api',
    kind,
    detail: '',
    waitedMs: null,
    to: null,
    ...overrides,
  };
}

describe('이력 문장', () => {
  beforeEach(() => setLocale('ko'));

  it.each<[HistoryView, string]>([
    [entry(1, 'started'), '시작'],
    [
      entry(1, 'needs_input', { detail: 'Bash terraform apply' }),
      '입력 필요: Bash terraform apply',
    ],
    [entry(1, 'needs_input'), '입력 필요'],
    [entry(1, 'resolved', { waitedMs: 90_000 }), '입력 해결(1분 기다림)'],
    [entry(1, 'done'), '완료'],
    [entry(1, 'failed', { detail: 'rate_limit' }), '실패: rate_limit'],
    [entry(1, 'ended', { detail: 'prompt_input_exit' }), '종료(사용자가 종료)'],
    [entry(1, 'ended', { detail: 'something_new' }), '종료(something_new)'],
    [entry(1, 'message_sent', { to: 'lab-b', detail: 'ping' }), '메시지 → lab-b: ping'],
    [entry(1, 'message_failed', { to: 'night', detail: 'hi' }), '전송 실패 → night: hi'],
  ])('%o → %s', (value, expected) => {
    // then
    expect(historyText(value)).toBe(expected);
  });

  it('영어', () => {
    // given
    setLocale('en');
    // then
    expect(historyText(entry(1, 'ended', { detail: 'vanished' }))).toBe(
      'ended (disappeared from list)',
    );
  });

  it('종료 이유 빈 값', () => {
    // then
    expect(endReasonText(null)).toBe('');
  });

  it('시각은 두 자리 시:분', () => {
    // then
    expect(clockText(new Date(2026, 11, 10, 9, 5).getTime())).toBe('09:05');
  });
});

describe('이력 목록', () => {
  const history = [
    entry(1, 'started', { sessionId: 'a', name: 'old-a' }),
    entry(2, 'started', { sessionId: 'b', name: 'b' }),
    entry(3, 'done', { sessionId: 'a', name: 'new-a' }),
  ];

  it('최근 것부터', () => {
    // then
    expect(historyRows(history, ALL_SESSIONS).map((h) => h.id)).toEqual(['3', '2', '1']);
  });

  it('세션 필터', () => {
    // then
    expect(historyRows(history, 'a').map((h) => h.id)).toEqual(['3', '1']);
  });

  it('개수 제한 없이 서버가 준 이력을 모두 돌려준다(쪽 나누기는 따로)', () => {
    // given
    const many = Array.from({ length: 200 }, (_, i) => entry(i, 'done'));
    // then
    expect(historyRows(many, ALL_SESSIONS)).toHaveLength(200);
  });

  it.each([
    ['needs_input', ['needs_input', 'resolved']],
    ['messages', ['message_sent', 'message_failed']],
    ['endings', ['ended', 'failed']],
  ] as const)('종류 필터 %s는 %o만 남긴다', (kind, kinds) => {
    // given
    const all = (
      [
        'started',
        'needs_input',
        'resolved',
        'done',
        'failed',
        'ended',
        'message_sent',
        'message_failed',
      ] as const
    ).map((k, i) => entry(i, k));
    // then
    const expected = all
      .map((h) => h.kind)
      .filter((k) => (kinds as readonly string[]).includes(k))
      .reverse();
    expect(historyRows(all, ALL_SESSIONS, kind).map((h) => h.kind)).toEqual(expected);
  });

  it('세션 필터와 종류 필터를 함께 적용한다', () => {
    // given
    const mixed = [
      entry(1, 'ended', { sessionId: 'a' }),
      entry(2, 'ended', { sessionId: 'b' }),
      entry(3, 'done', { sessionId: 'a' }),
    ];
    // then
    expect(historyRows(mixed, 'a', 'endings').map((h) => h.id)).toEqual(['1']);
  });
  it('필터 목록은 처음 나온 순서, 이름은 가장 최근 이름', () => {
    // then
    expect(historySessions(history)).toEqual([
      { id: 'a', name: 'new-a' },
      { id: 'b', name: 'b' },
    ]);
  });
});

describe('이력 쪽 나누기', () => {
  /** 최근 것부터 정렬된 n줄(id가 클수록 최근) */
  function newestFirst(n: number): HistoryView[] {
    return Array.from({ length: n }, (_, i) => entry(n - 1 - i, 'done'));
  }

  it('한 쪽은 20줄, 전체 쪽 수를 계산한다', () => {
    // when
    const result = historyPage(newestFirst(45), { page: 1, anchorId: null });
    // then
    expect(HISTORY_PAGE_SIZE).toBe(20);
    expect(result.rows).toHaveLength(20);
    expect(result.rows[0]?.id).toBe('44');
    expect(result.pages).toBe(3);
    expect(result.anchorId).toBeNull();
  });

  it('마지막 쪽은 남은 줄만, 범위를 넘는 쪽 번호는 끝 쪽으로', () => {
    // when
    const last = historyPage(newestFirst(45), { page: 3, anchorId: '44' });
    const beyond = historyPage(newestFirst(45), { page: 9, anchorId: '44' });
    // then
    expect(last.rows.map((r) => r.id)).toEqual(['4', '3', '2', '1', '0']);
    expect(beyond.page).toBe(3);
  });

  it('이력이 없어도 1쪽', () => {
    // then
    expect(historyPage([], { page: 2, anchorId: null })).toMatchObject({
      page: 1,
      pages: 1,
      rows: [],
    });
  });

  it('2쪽을 보는 중에 새 이력이 와도 보던 줄이 그대로이고, 새로 온 수를 알려 준다', () => {
    // given: 45줄일 때 2쪽으로 넘어가 기준 줄을 정한다
    const before = historyPage(newestFirst(45), { page: 2, anchorId: null });
    // when: 새 이력 3줄이 맨 앞에 붙는다
    const after = historyPage(newestFirst(48), { page: 2, anchorId: before.anchorId });
    // then
    expect(before.anchorId).toBe('44');
    expect(after.rows.map((r) => r.id)).toEqual(before.rows.map((r) => r.id));
    expect(after.newer).toBe(3);
    expect(after.anchorId).toBe('44');
  });

  it('1쪽은 늘 최신을 보여 주고 기준 줄을 두지 않는다', () => {
    // when
    const result = historyPage(newestFirst(48), { page: 1, anchorId: '44' });
    // then
    expect(result.rows[0]?.id).toBe('47');
    expect(result.newer).toBe(0);
    expect(result.anchorId).toBeNull();
  });

  it('기준 줄이 사라졌으면(필터 변경 등) 기준 없이 센다', () => {
    // when
    const result = historyPage(newestFirst(45), { page: 2, anchorId: 'gone' });
    // then
    expect(result.rows[0]?.id).toBe('24');
    expect(result.newer).toBe(0);
  });
});

describe('이력에서 이어 열기', () => {
  it('이어 열 수 있는 세션마다 가장 최근 종료 줄 하나에만 버튼을 단다', () => {
    // given: a는 두 번 끝났고, b는 이어 열 수 없다
    const history = [
      entry(1, 'ended', { sessionId: 'a' }),
      entry(2, 'started', { sessionId: 'a' }),
      entry(3, 'ended', { sessionId: 'a' }),
      entry(4, 'ended', { sessionId: 'b' }),
      entry(5, 'done', { sessionId: 'c' }),
    ];
    // then
    expect(resumeRowIds(history, ['a', 'c'])).toEqual(new Set(['3']));
    expect(resumeRowIds(history, [])).toEqual(new Set());
  });
});
