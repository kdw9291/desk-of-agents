import { afterEach, describe, expect, it } from 'vitest';
import type { SessionView } from '../../src/shared/view.js';
import { activityText, formatDuration, messageLine } from '../../src/web/format.js';
import { detectLocale, getLocale, setLocale, t } from '../../src/web/i18n.js';

afterEach(() => setLocale('ko'));

describe('detectLocale', () => {
  it.each<[string | null, string[], string]>([
    ['en', ['ko-KR'], 'en'],
    [null, ['ko-KR', 'en-US'], 'ko'],
    [null, ['en-GB'], 'en'],
    [null, ['ja-JP', 'ko'], 'ko'],
    [null, ['ja-JP'], 'en'],
    ['<script>', ['ko'], 'ko'],
    [null, [], 'en'],
  ])('저장값 %s, 브라우저 %o → %s', (stored, languages, expected) => {
    // then
    expect(detectLocale(stored, languages)).toBe(expected);
  });
});

describe('영어 문구', () => {
  const session: SessionView = {
    id: 's',
    name: 's',
    cwd: null,
    status: 'needs_input',
    needsInputSince: null,
    lastPrompt: null,
    lastTool: null,
    pending: { name: 'Bash', target: 'rm x' },
    error: null,
    endedReason: null,
    backgroundRunning: 0,
    subagents: [],
    unanswered: 0,
    lastEventAt: null,
    open: { action: 'focus', reason: null },
  };

  it('setLocale(en)이면 시간·지금 하는 일·메시지가 영어', () => {
    // when
    setLocale('en');
    // then
    expect(getLocale()).toBe('en');
    expect(formatDuration(2 * 3_600_000 + 5 * 60_000)).toBe('2h 5m');
    expect(activityText(session)).toBe('Waiting for approval: Bash · rm x');
    expect(
      activityText({ ...session, status: 'working', pending: null, backgroundRunning: 1 }),
    ).toBe('1 background task');
    expect(
      messageLine({
        id: 'm',
        from: { sessionId: 'a', name: 'a' },
        to: { sessionId: 'b', name: 'b' },
        summary: 'hi',
        preview: 'hi',
        sentAt: 0,
        receivedAt: null,
        sendResult: 'sent',
        failReason: null,
        reply: 'awaiting',
      }),
    ).toBe('a → b · hi · not delivered yet');
  });

  it('두 언어 사전의 키 구조가 같다', () => {
    // given
    const shape = (value: unknown): unknown =>
      typeof value === 'object' && value !== null
        ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v)]))
        : typeof value;
    const ko = shape(t());
    setLocale('en');
    // then
    expect(shape(t())).toEqual(ko);
  });
});
