import { beforeEach, describe, expect, it } from 'vitest';
import type { HistoryKind, HistoryView } from '../../src/shared/view.js';
import {
  ALL_SESSIONS,
  clockText,
  endReasonText,
  historyRows,
  historySessions,
  historyText,
  MAX_HISTORY_SHOWN,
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

  it(`최대 ${MAX_HISTORY_SHOWN}개`, () => {
    // given
    const many = Array.from({ length: 80 }, (_, i) => entry(i, 'done'));
    // then
    expect(historyRows(many, ALL_SESSIONS)).toHaveLength(MAX_HISTORY_SHOWN);
  });

  it('필터 목록은 처음 나온 순서, 이름은 가장 최근 이름', () => {
    // then
    expect(historySessions(history)).toEqual([
      { id: 'a', name: 'new-a' },
      { id: 'b', name: 'b' },
    ]);
  });
});
