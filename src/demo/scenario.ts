// 데모 시나리오: 실제 Claude Code hook과 같은 모양의 가짜 이벤트(시각순).
// collector가 받는 원본 JSON과 같으므로 sanitize → 서버 → 상태 머신 경로를 그대로 탄다.
// 한 바퀴(ROUND_MS)마다 세션 id에 바퀴 번호를 붙여 새 세션으로 다시 시작한다
// (끝난 세션 기록과 겹치지 않게).
//
// 보여 주는 것: working·needs_input·done·idle·failed·ended, 서브에이전트, ListAgents 둘러보기,
// 메시지(보냄·답장·전송 실패·화면 밖에서 온 메시지·상대 종료로 답할 수 없음).
// stale은 30분 무소식이나 서버 재시작 후에만 생기므로 데모에 없다.

export const ROUND_MS = 40_000;

export interface DemoStep {
  /** 바퀴 시작 기준 ms */
  at: number;
  /** CLAUDE_CODE_MESSAGING_SOCKET 값(메시지 송수신 짝짓기에 쓰인다) */
  socket: string;
  hook: Record<string, unknown>;
}

const PIPE = '\\\\.\\pipe\\LOCAL\\cc-msg-demo-';

interface Actor {
  key: string;
  name: string;
}

const API: Actor = { key: 'api', name: 'api-server' };
const INFRA: Actor = { key: 'infra', name: 'infra-deploy' };
const DOCS: Actor = { key: 'docs', name: 'docs-translate' };
const LINT: Actor = { key: 'lint', name: 'lint-fix' };
const RELEASE: Actor = { key: 'release', name: 'release-notes' };
const RESEARCH: Actor = { key: 'research', name: 'research' };
const REVIEW: Actor = { key: 'review', name: 'code-review' };

/** 바퀴마다 다른 세션 id */
export function demoSessionId(actor: string, round: number): string {
  return `demo-r${String(round)}-${actor}`;
}

export function demoScenario(round: number): DemoStep[] {
  const steps: DemoStep[] = [];
  const sock = (a: Actor): string => `${PIPE}${a.key}-${String(round)}`;
  const sid = (a: Actor): string => demoSessionId(a.key, round);
  const at = (time: number, a: Actor, hook: Record<string, unknown>): void => {
    steps.push({ at: time, socket: sock(a), hook: { session_id: sid(a), ...hook } });
  };
  const start = (time: number, a: Actor): void =>
    at(time, a, { hook_event_name: 'SessionStart', source: 'startup', session_title: a.name });
  const prompt = (time: number, a: Actor, text: string): void =>
    at(time, a, {
      hook_event_name: 'UserPromptSubmit',
      prompt_id: `${sid(a)}-p${String(time)}`,
      session_title: a.name,
      prompt: text,
    });
  const tool = (time: number, a: Actor, name: string, input: Record<string, unknown>): void =>
    at(time, a, {
      hook_event_name: 'PreToolUse',
      tool_name: name,
      tool_use_id: `${sid(a)}-t${String(time)}`,
      tool_input: input,
    });
  /** 받는 쪽 수신(받는 사람이 있으면)과 보내는 쪽 결과 */
  const message = (
    time: number,
    from: Actor | { name: string; socket: string },
    to: Actor | { name: string },
    body: string,
    delivered = true,
  ): void => {
    const fromSocket = 'key' in from ? sock(from) : from.socket;
    if (delivered && 'key' in to) {
      at(time, to, {
        hook_event_name: 'UserPromptSubmit',
        prompt_id: `${sid(to)}-m${String(time)}`,
        prompt: `<cross-session-message from="uds:${fromSocket}" from-name="${from.name}" from-mode="prompting">\n${body}\n</cross-session-message>`,
      });
    }
    if ('key' in from) {
      at(time + 20, from, {
        hook_event_name: 'PostToolUse',
        tool_name: 'SendMessage',
        tool_use_id: `${sid(from)}-s${String(time)}`,
        tool_input: { to: to.name, summary: body, message: body },
        tool_response: delivered
          ? { success: true, message: 'sent', msg_id: `${sid(from)}-${String(time)}` }
          : { success: false, display: `Not sent — no agent named '${to.name}' is reachable.` },
      });
    }
  };
  const end = (time: number, a: Actor): void =>
    at(time, a, { hook_event_name: 'SessionEnd', reason: 'other' });

  // 출근
  for (const [i, a] of [API, INFRA, DOCS, LINT, RELEASE, RESEARCH, REVIEW].entries()) {
    start(i * 150, a);
  }
  prompt(1200, API, 'Refactor the login API');
  tool(1600, API, 'Edit', { file_path: 'src/auth/login.ts' });
  at(2000, API, {
    hook_event_name: 'SubagentStart',
    agent_id: `${sid(API)}-x`,
    agent_type: 'Explore',
  });

  prompt(1300, INFRA, 'Check the deploy script');
  at(2400, INFRA, {
    hook_event_name: 'PermissionRequest',
    prompt_id: `${sid(INFRA)}-p1300`,
    tool_name: 'Bash',
    tool_input: { command: 'terraform apply' },
  });

  prompt(1400, DOCS, 'Translate the README');
  tool(1800, DOCS, 'Read', { file_path: 'README.md' });
  at(7000, DOCS, { hook_event_name: 'Stop', prompt_id: `${sid(DOCS)}-p1400` });

  prompt(1500, LINT, 'Fix the lint errors');
  at(4000, LINT, {
    hook_event_name: 'StopFailure',
    prompt_id: `${sid(LINT)}-p1500`,
    error: 'rate_limit',
  });

  prompt(1600, RELEASE, 'Draft the release notes');
  tool(2200, RELEASE, 'Grep', { pattern: 'feat:' });

  prompt(1700, REVIEW, 'Review the open PR');
  tool(2600, REVIEW, 'Read', { file_path: 'src/server/server.ts' });

  // 메시지
  tool(9000, API, 'ListAgents', {});
  message(10_500, API, DOCS, 'Can you translate the new login error messages?');
  at(13_000, DOCS, { hook_event_name: 'Stop', prompt_id: `${sid(DOCS)}-m10500` });
  message(14_000, DOCS, API, 'Done — see docs/errors.md');
  tool(15_000, API, 'Bash', { command: 'npm test' });
  message(16_500, REVIEW, RESEARCH, 'Could you check the benchmark numbers?');
  at(17_500, RESEARCH, { hook_event_name: 'Stop', prompt_id: `${sid(RESEARCH)}-m16500` });
  message(
    18_500,
    { name: 'laptop-2', socket: `${PIPE}laptop-2` },
    RESEARCH,
    'Hi from the other laptop',
  );
  at(19_500, RESEARCH, { hook_event_name: 'Stop', prompt_id: `${sid(RESEARCH)}-m18500` });
  message(20_500, RELEASE, { name: 'night-batch' }, 'Release notes are ready', false);
  at(21_500, RELEASE, { hook_event_name: 'Stop', prompt_id: `${sid(RELEASE)}-p1600` });
  end(24_000, REVIEW);

  // 퇴근: 다음 바퀴 전에 모두 나간다(데모는 열기가 꺼져 있어 ENDED_HOLD_NO_OPEN 10초 동안 "퇴근" 표시 뒤 사라짐)
  for (const [i, a] of [API, INFRA, DOCS, LINT, RELEASE, RESEARCH].entries()) {
    end(28_500 + i * 150, a);
  }
  return steps.sort((a, b) => a.at - b.at);
}
