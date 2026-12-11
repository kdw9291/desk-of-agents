import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { MessageView, SessionView } from '../../src/shared/view.js';
import { SESSION_STATUSES } from '../../src/shared/view.js';
import {
  activityText,
  formatDuration,
  isUnanswered,
  messageLine,
  messageState,
  messageStateLabel,
  subagentText,
  waitLevel,
} from '../../src/web/format.js';
import { contrastRatio, PAGE_THEMES, STATUS_CHIPS } from '../../src/web/palette.js';

const NOW = 1_800_000_000_000;

function session(overrides: Partial<SessionView> = {}): SessionView {
  return {
    id: 's1',
    name: 'lab',
    cwd: null,
    status: 'idle',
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

describe('formatDuration', () => {
  it.each([
    [0, '0초'],
    [45_000, '45초'],
    [12 * 60_000, '12분'],
    [2 * 3_600_000, '2시간'],
    [2 * 3_600_000 + 5 * 60_000, '2시간 5분'],
  ])('%d ms → %s', (ms, text) => {
    // then
    expect(formatDuration(ms)).toBe(text);
  });
});

describe('waitLevel', () => {
  it.each([
    [10 * 60_000, 'normal'],
    [30 * 60_000, 'long'],
    [2 * 3_600_000, 'very_long'],
  ])('%d ms 대기 → %s', (waited, level) => {
    // then
    expect(waitLevel(session({ status: 'needs_input', needsInputSince: NOW - waited }), NOW)).toBe(
      level,
    );
  });

  it('needs_input이 아니면 none', () => {
    // then
    expect(waitLevel(session({ needsInputSince: NOW - 3_600_000 }), NOW)).toBe('none');
  });
});

describe('activityText', () => {
  it.each<[Partial<SessionView>, string]>([
    [
      { status: 'needs_input', pending: { name: 'Bash', target: 'rm x' } },
      '승인 대기: Bash · rm x',
    ],
    [{ status: 'needs_input' }, '사용자 응답을 기다리는 중'],
    [{ status: 'working', lastTool: { name: 'Read', target: 'a.ts' } }, 'Read · a.ts'],
    [{ status: 'working', backgroundRunning: 2 }, '백그라운드 작업 2개'],
    [{ status: 'failed', error: 'rate_limit' }, '오류: rate_limit'],
    [{ status: 'ended', endedReason: 'vanished' }, '종료됨 (목록에서 사라짐)'],
    [{ status: 'done', lastPrompt: { kind: 'user', preview: '테스트 돌려줘' } }, '테스트 돌려줘'],
    [
      {
        status: 'idle',
        lastPrompt: {
          kind: 'message',
          from: 'x',
          fromName: 'lab-c',
          fromMode: '',
          preview: 'ping',
          bodyHash: 'h',
        },
      },
      'lab-c의 메시지: ping',
    ],
    [
      { status: 'idle', lastPrompt: { kind: 'task', taskId: 'b', status: 'completed' } },
      '백그라운드 작업 알림: completed',
    ],
  ])('%o → %s', (overrides, text) => {
    // then
    expect(activityText(session(overrides))).toBe(text);
  });
});

describe('subagentText', () => {
  it('실행 중인 서브에이전트만, 대기 중이면 ❗', () => {
    // given
    const s = session({
      subagents: [
        {
          id: 'a',
          type: 'Explore',
          status: 'running',
          lastTool: { name: 'Glob', target: '*.ts' },
          needsInput: true,
        },
        { id: 'b', type: 'Plan', status: 'finished', lastTool: null, needsInput: false },
      ],
    });
    // then
    expect(subagentText(s)).toBe('서브에이전트: Explore ❗(Glob · *.ts)');
  });
});

describe('메시지 목록 줄과 상태', () => {
  const base: MessageView = {
    id: 'm',
    from: { sessionId: 'a', name: 'lab-c' },
    to: { sessionId: 'b', name: 'lab-b' },
    summary: '핑',
    preview: 'ping',
    sentAt: NOW,
    receivedAt: NOW,
    sendResult: 'sent',
    failReason: null,
    reply: 'awaiting',
  };

  it.each<[Partial<MessageView>, string, string, boolean]>([
    [{}, 'lab-c → lab-b · 핑', '답 대기', true],
    [{ receivedAt: null }, 'lab-c → lab-b · 핑 · 도착 확인 전', '답 대기', true],
    [{ reply: 'replied' }, 'lab-c → lab-b · 핑', '답함', false],
    [{ reply: 'cannot_reply' }, 'lab-c → lab-b · 핑', '답할 수 없음(상대 종료)', false],
    [
      { sendResult: 'failed', reply: 'awaiting', failReason: 'Not sent' },
      'lab-c → lab-b · Not sent',
      '전송 실패',
      false,
    ],
    [{ reply: 'not_applicable' }, 'lab-c → lab-b · 핑', '', false],
  ])('%o → "%s" [%s] 미답=%s', (overrides, line, label, unanswered) => {
    // given
    const m = { ...base, ...overrides };
    // then
    expect(messageLine(m)).toBe(line);
    expect(messageStateLabel(messageState(m))).toBe(label);
    expect(isUnanswered(m)).toBe(unanswered);
  });
});

describe('명도 대비(4.5:1 이상)', () => {
  it.each(SESSION_STATUSES)('%s 칩', (status) => {
    // given
    const chip = STATUS_CHIPS[status];
    // then
    expect(contrastRatio(chip.fg, chip.bg)).toBeGreaterThanOrEqual(4.5);
  });

  const PAIRS = [
    ['text', 'background'],
    ['text', 'surface'],
    ['muted', 'background'],
    ['muted', 'surface'],
    ['warn', 'surface'],
    ['danger', 'surface'],
    ['danger', 'background'],
  ] as const;

  it.each(
    (['day', 'night'] as const).flatMap((theme) =>
      PAIRS.map(([fg, bg]) => [theme, fg, bg] as const),
    ),
  )('%s: %s 글자 / %s 배경', (theme, fg, bg) => {
    // then
    const colors = PAGE_THEMES[theme];
    expect(contrastRatio(colors[fg], colors[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it('CSS 변수가 팔레트와 같다(주간은 :root, 야간은 data-theme=night)', () => {
    // given
    const css = readFileSync(new URL('../../src/web/static/app.css', import.meta.url), 'utf8');
    const night = css.slice(css.indexOf(":root[data-theme='night']"));
    const day = css.slice(0, css.indexOf(":root[data-theme='night']"));
    // then
    for (const [name, value] of Object.entries(PAGE_THEMES.day)) {
      expect(day).toContain(`--${name}: ${value};`);
    }
    for (const [name, value] of Object.entries(PAGE_THEMES.night)) {
      expect(night).toContain(`--${name}: ${value};`);
    }
  });

  it('CSS에 직접 쓴 색이 변수 정의 밖에 없다(테마가 바뀌지 않는 곳이 없게)', () => {
    // given
    const css = readFileSync(new URL('../../src/web/static/app.css', import.meta.url), 'utf8');
    const rules = css.replace(/^\s*--[\w-]+: #[0-9a-f]{6};$/gim, '');
    // then
    // 포커스 테두리 파랑은 두 테마 모두에서 잘 보여 그대로 둔다
    expect(rules.match(/#[0-9a-f]{3,6}(?![0-9a-f])/gi) ?? []).toEqual(['#3b82f6']);
  });

  it('계산식 확인: 검정/흰색은 21:1', () => {
    // then
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });
});
