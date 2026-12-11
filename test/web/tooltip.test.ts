import { afterEach, describe, expect, it } from 'vitest';
import type { MessageView, SessionView } from '../../src/shared/view.js';
import { setLocale } from '../../src/web/i18n.js';
import { clientToLogical } from '../../src/web/scene/layout.js';
import { newAlerts, tooltipContent } from '../../src/web/tooltip.js';

const NOW = 1_000_000_000;

function session(id: string, overrides: Partial<SessionView> = {}): SessionView {
  return {
    id,
    name: id,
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
    open: { action: 'none', reason: null },
    ...overrides,
  };
}

afterEach(() => setLocale('ko'));

describe('tooltipContent', () => {
  it('상태·대기 시간·지금 하는 일·서브에이전트·폴더·미답·마지막 소식을 순서대로 담는다', () => {
    // given
    const s = session('infra', {
      status: 'needs_input',
      needsInputSince: NOW - 12 * 60_000,
      pending: { name: 'Bash', target: 'terraform apply' },
      subagents: [
        { id: 'a', type: 'Explore', status: 'running', lastTool: null, needsInput: false },
      ],
      cwd: 'C:/work/infra',
      unanswered: 2,
      lastEventAt: NOW - 30_000,
    });
    // when
    const tip = tooltipContent(s, NOW);
    // then
    expect(tip.title).toBe('infra');
    expect(tip.statusText).toBe('입력 필요 · 12분째 대기');
    expect(tip.lines).toEqual([
      '승인 대기: Bash · terraform apply',
      '서브에이전트: Explore',
      '폴더: C:/work/infra',
      '미답 메시지 2',
      '마지막 소식: 30초 전',
    ]);
  });

  it('빈 값은 줄을 만들지 않는다', () => {
    // when
    const tip = tooltipContent(session('a'), NOW);
    // then
    expect(tip.statusText).toBe('대기');
    expect(tip.lines).toEqual([]);
  });

  it('받은 미답 쪽지를 최근 것부터 TOOLTIP_NOTES통까지, 나머지는 개수로 붙인다', () => {
    // given
    const note = (
      id: string,
      agoMin: number,
      overrides: Partial<MessageView> = {},
    ): MessageView => ({
      id,
      from: { sessionId: 'x', name: 'lab-c' },
      to: { sessionId: 'a', name: 'a' },
      summary: id,
      preview: '',
      sentAt: NOW - agoMin * 60_000,
      receivedAt: NOW,
      sendResult: 'sent',
      failReason: null,
      reply: 'awaiting',
      ...overrides,
    });
    const messages = [
      note('m1', 50),
      note('m2', 40),
      note('m3', 30),
      note('m4', 20),
      note('m5', 10),
      note('done', 5, { reply: 'replied' }),
      note('fail', 5, { sendResult: 'failed' }),
      note('other', 5, { to: { sessionId: 'b', name: 'b' } }),
    ];
    // when
    const tip = tooltipContent(session('a'), NOW, messages);
    // then
    expect(tip.lines).toEqual([
      '✉ lab-c: m5 (10분 전)',
      '✉ lab-c: m4 (20분 전)',
      '✉ lab-c: m3 (30분 전)',
      '외 2통',
    ]);
  });

  it('영어로도 나온다', () => {
    // given
    setLocale('en');
    // when
    const tip = tooltipContent(session('a', { cwd: '/w', lastEventAt: NOW - 120_000 }), NOW);
    // then
    expect(tip.lines).toEqual(['Folder: /w', 'Last activity: 2m ago']);
  });
});

describe('tooltipContent: 열기 안내', () => {
  it.each<[SessionView['open'], string]>([
    [{ action: 'focus', reason: null }, '클릭: 이 세션 창으로 이동'],
    [{ action: 'desktop', reason: null }, '클릭: 데스크톱 앱에서 열기'],
    [{ action: 'resume', reason: null }, '클릭: 새 창에서 이어 열기'],
    [{ action: 'none', reason: 'no_conversation' }, '대화가 없어 이어 열 수 없음'],
    [{ action: 'none', reason: 'no_window' }, '창이 없는 세션(-p)'],
  ])('%o → 마지막 줄 %s', (open, line) => {
    // when
    const tip = tooltipContent(session('a', { open, cwd: '/w' }), NOW);
    // then
    expect(tip.lines.at(-1)).toBe(line);
  });

  it('영어로도 나온다', () => {
    // given
    setLocale('en');
    // when
    const tip = tooltipContent(session('a', { open: { action: 'resume', reason: null } }), NOW);
    // then
    expect(tip.lines).toEqual(['Click: resume in a new window']);
  });
});

describe('newAlerts', () => {
  it('첫 접속(이전 뷰 없음)에는 알리지 않는다', () => {
    // then
    expect(newAlerts(null, [session('a', { status: 'needs_input' })])).toEqual([]);
  });

  it('새로 입력 필요·실패가 된 세션만 한 번 알린다', () => {
    // given
    const prev = [session('a', { status: 'working' }), session('b', { status: 'needs_input' })];
    const next = [
      session('a', { status: 'needs_input' }),
      session('b', { status: 'needs_input' }),
      session('c', { status: 'failed' }),
      session('d', { status: 'done' }),
    ];
    // then
    expect(newAlerts(prev, next)).toEqual(['a: 입력이 필요합니다', 'c: 실패했습니다']);
  });

  it('입력 필요에서 실패로 바뀌어도 알린다', () => {
    // then
    expect(
      newAlerts([session('a', { status: 'needs_input' })], [session('a', { status: 'failed' })]),
    ).toEqual(['a: 실패했습니다']);
  });
});

describe('clientToLogical', () => {
  it('늘어난 캔버스 위 좌표를 논리 좌표로 바꾼다', () => {
    // given: 논리 320×200 캔버스가 (10,20)에 1280×800으로 표시됨
    const box = { left: 10, top: 20, width: 1280, height: 800 };
    // then
    expect(clientToLogical({ width: 320, height: 200 }, box, 10, 20)).toEqual({ x: 0, y: 0 });
    expect(clientToLogical({ width: 320, height: 200 }, box, 650, 420)).toEqual({ x: 160, y: 100 });
  });

  it('크기가 0이면 어느 칸에도 걸리지 않는 좌표', () => {
    // then
    expect(
      clientToLogical({ width: 320, height: 200 }, { left: 0, top: 0, width: 0, height: 0 }, 5, 5),
    ).toEqual({ x: -1, y: -1 });
  });
});
