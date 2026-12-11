import { describe, expect, it } from 'vitest';
import { sanitize, type SanitizeDeps } from '../../src/shared/sanitize.js';

const deps: SanitizeDeps = {
  now: 1000,
  socket: '\\\\.\\pipe\\LOCAL\\cc-msg-a',
  hash: (t) => `h:${t}`,
};

const base = {
  session_id: 's1',
  transcript_path: 'C:\\Users\\someone\\.claude\\projects\\x.jsonl',
  cwd: 'C:\\work',
  permission_mode: 'default',
  prompt_id: 'p1',
};

describe('sanitize 공통', () => {
  it('식별 필드와 collector 정보를 담고 transcript_path는 버린다', () => {
    // when
    const result = sanitize({ ...base, hook_event_name: 'Stop', background_tasks: [] }, deps);
    // then
    expect(result).toEqual({
      v: 1,
      at: 1000,
      socket: '\\\\.\\pipe\\LOCAL\\cc-msg-a',
      sessionId: 's1',
      event: 'Stop',
      promptId: 'p1',
      cwd: 'C:\\work',
      permissionMode: 'default',
      backgroundTasks: [],
    });
  });

  it.each([
    ['session_id 없음', { hook_event_name: 'Stop' }],
    ['모르는 이벤트', { session_id: 's1', hook_event_name: 'FileChanged' }],
    ['객체가 아님', 'text'],
    ['null', null],
    ['배열', []],
  ])('%s 이면 null', (_name, raw) => {
    // then
    expect(sanitize(raw, deps)).toBeNull();
  });

  it('CLAUDE_PID와 실행 위치를 형식이 맞을 때만 담는다', () => {
    // when
    const ok = sanitize(
      { ...base, hook_event_name: 'SessionStart' },
      { ...deps, pid: '17456', entrypoint: 'claude-desktop' },
    );
    const bad = sanitize(
      { ...base, hook_event_name: 'SessionStart' },
      { ...deps, pid: '17456 & calc', entrypoint: 'CLI;rm' },
    );
    // then
    expect(ok).toMatchObject({ pid: 17456, entrypoint: 'claude-desktop' });
    expect(bad).not.toHaveProperty('pid');
    expect(bad).not.toHaveProperty('entrypoint');
  });

  it('socket이 없으면 null로 둔다', () => {
    // when
    const result = sanitize({ ...base, hook_event_name: 'SessionEnd' }, { ...deps, socket: '' });
    // then
    expect(result?.socket).toBeNull();
  });

  it('보내지 않는 필드는 결과에 없다', () => {
    // given
    const raw = {
      ...base,
      hook_event_name: 'Stop',
      last_assistant_message: '비밀 답변',
      agent_transcript_path: 'x',
      scratchpad_dir: 'x',
      session_crons: [],
    };
    // when
    const text = JSON.stringify(sanitize(raw, deps));
    // then
    for (const word of ['비밀', 'transcript', 'scratchpad', 'crons', 'someone']) {
      expect(text).not.toContain(word);
    }
  });

  it('__proto__ 키가 있어도 결과와 Object.prototype이 오염되지 않는다', () => {
    // given
    const raw = JSON.parse(
      '{"session_id":"s1","hook_event_name":"Stop","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}',
    ) as unknown;
    // when
    const result = sanitize(raw, deps) as unknown as Record<string, unknown>;
    // then
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
    expect(result['polluted']).toBeUndefined();
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('세션 이름과 id의 제어 문자를 지우고 자른다', () => {
    // given
    const raw = {
      session_id: 's\u001b[2J1',
      hook_event_name: 'SessionStart',
      source: 'startup',
      session_title: `\u202e${'이'.repeat(200)}`,
    };
    // when
    const result = sanitize(raw, deps);
    // then
    expect(result?.sessionId).toBe('s1');
    expect([...(result?.sessionTitle ?? '')]).toHaveLength(120);
    expect(result?.source).toBe('startup');
  });
});

describe('UserPromptSubmit', () => {
  it('prompt를 분류해 담는다', () => {
    // when
    const result = sanitize({ ...base, hook_event_name: 'UserPromptSubmit', prompt: '안녕' }, deps);
    // then
    expect(result?.prompt).toEqual({ kind: 'user', preview: '안녕' });
  });
});

describe('도구 이벤트', () => {
  it.each([
    ['Bash', { command: 'npm test', description: 'x' }, 'npm test'],
    ['PowerShell', { command: 'Get-ChildItem' }, 'Get-ChildItem'],
    ['Read', { file_path: 'C:\\a.ts' }, 'C:\\a.ts'],
    ['Write', { file_path: 'b.ts', content: '비밀 내용' }, 'b.ts'],
    ['Edit', { file_path: 'c.ts', old_string: '비밀', new_string: '비밀2' }, 'c.ts'],
    ['NotebookEdit', { notebook_path: 'n.ipynb', new_source: '비밀' }, 'n.ipynb'],
    ['Grep', { pattern: 'TODO', path: '.' }, 'TODO'],
    ['Glob', { pattern: '**/*.ts' }, '**/*.ts'],
    ['Agent', { description: '코드 조사', prompt: '긴 지시' }, '코드 조사'],
    ['WebFetch', { url: 'https://example.com', prompt: 'x' }, ''],
  ])('%s 는 대상 한 줄만 남긴다', (toolName, input, target) => {
    // given: 원문이 드러나지 않는 가짜 해시
    const opaque: SanitizeDeps = { ...deps, hash: (t) => `H${t.length}` };
    // when
    const result = sanitize(
      {
        ...base,
        hook_event_name: 'PreToolUse',
        tool_name: toolName,
        tool_use_id: 't1',
        tool_input: input,
      },
      opaque,
    );
    // then
    expect(result?.tool).toEqual({
      name: toolName,
      target,
      inputHash: `H${JSON.stringify(input).length}`,
    });
    expect(result?.toolUseId).toBe('t1');
    expect(JSON.stringify(result)).not.toContain('비밀');
  });

  it('PermissionRequest와 PostToolUse의 입력 해시가 같다', () => {
    // given
    const input = { command: 'git push', description: 'push' };
    // when
    const req = sanitize(
      { ...base, hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: input },
      deps,
    );
    const post = sanitize(
      {
        ...base,
        hook_event_name: 'PostToolUse',
        tool_name: 'Bash',
        tool_input: input,
        tool_response: { stdout: '비밀' },
      },
      deps,
    );
    // then
    expect(req?.tool?.inputHash).toBe(post?.tool?.inputHash);
    expect(JSON.stringify(post)).not.toContain('비밀');
  });

  it('긴 명령은 120자로 자른다', () => {
    // when
    const result = sanitize(
      {
        ...base,
        hook_event_name: 'PreToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'x'.repeat(500) },
      },
      deps,
    );
    // then
    expect([...(result?.tool?.target ?? '')]).toHaveLength(120);
  });

  it('서브에이전트의 도구 이벤트는 agent_id·agent_type을 담는다', () => {
    // when
    const result = sanitize(
      {
        ...base,
        hook_event_name: 'PreToolUse',
        tool_name: 'Glob',
        tool_input: {},
        agent_id: 'a1',
        agent_type: 'Explore',
      },
      deps,
    );
    // then
    expect(result).toMatchObject({ agentId: 'a1', agentType: 'Explore' });
  });

  it('PostToolUseFailure는 오류 문구와 중단 여부를 담는다', () => {
    // when
    const result = sanitize(
      {
        ...base,
        hook_event_name: 'PostToolUseFailure',
        tool_name: 'Bash',
        tool_input: {},
        error: 'Exit code 1',
        is_interrupt: false,
      },
      deps,
    );
    // then
    expect(result).toMatchObject({ error: 'Exit code 1', isInterrupt: false });
  });
});

describe('SendMessage', () => {
  const input = { to: 'lab-b [aea02b]', summary: '핑', message: '\nping from lab-c\n' };

  it('입력에서 to·summary·본문 미리보기·본문 해시(앞뒤 공백 제거)를 남긴다', () => {
    // when
    const result = sanitize(
      { ...base, hook_event_name: 'PreToolUse', tool_name: 'SendMessage', tool_input: input },
      deps,
    );
    // then
    expect(result?.send).toEqual({
      to: 'lab-b [aea02b]',
      summary: '핑',
      preview: 'ping from lab-c',
      messageHash: 'h:ping from lab-c',
    });
    expect(result?.tool?.target).toBe('lab-b [aea02b]');
  });

  it('성공 결과는 success·msg_id·display만 남긴다', () => {
    // when
    const result = sanitize(
      {
        ...base,
        hook_event_name: 'PostToolUse',
        tool_name: 'SendMessage',
        tool_input: input,
        tool_response: {
          success: true,
          message: '긴 안내문',
          display: '→ sent to lab-b',
          msg_id: 'm1',
        },
      },
      deps,
    );
    // then
    expect(result?.sendResult).toEqual({ success: true, msgId: 'm1', display: '→ sent to lab-b' });
    expect(JSON.stringify(result)).not.toContain('긴 안내문');
  });

  it('실패 결과는 msgId가 null이다', () => {
    // when
    const result = sanitize(
      {
        ...base,
        hook_event_name: 'PostToolUse',
        tool_name: 'SendMessage',
        tool_input: input,
        tool_response: { success: false, display: 'Not sent — no agent named lab-b' },
      },
      deps,
    );
    // then
    expect(result?.sendResult).toEqual({
      success: false,
      msgId: null,
      display: 'Not sent — no agent named lab-b',
    });
  });
});

describe('Stop·Notification·기타', () => {
  it('background_tasks는 id·type·status만 남긴다', () => {
    // given
    const tasks = [
      { id: 'b1', type: 'shell', status: 'running', description: '비밀', command: 'sleep 60' },
    ];
    // when
    const result = sanitize({ ...base, hook_event_name: 'Stop', background_tasks: tasks }, deps);
    // then
    expect(result?.backgroundTasks).toEqual([{ id: 'b1', type: 'shell', status: 'running' }]);
  });

  it('background_tasks가 배열이 아니면 빈 배열로 둔다', () => {
    // then
    expect(
      sanitize({ ...base, hook_event_name: 'Stop', background_tasks: 'x' }, deps)?.backgroundTasks,
    ).toEqual([]);
  });

  it('Notification은 종류와 120자 문구를 남긴다', () => {
    // when
    const result = sanitize(
      {
        ...base,
        hook_event_name: 'Notification',
        notification_type: 'permission_prompt',
        message: 'Claude needs your permission',
      },
      deps,
    );
    // then
    expect(result).toMatchObject({
      notificationType: 'permission_prompt',
      message: 'Claude needs your permission',
    });
  });

  it('StopFailure의 오류 종류를 남긴다(문자열 또는 객체의 type)', () => {
    // then
    expect(
      sanitize({ ...base, hook_event_name: 'StopFailure', error: 'rate_limit' }, deps)?.error,
    ).toBe('rate_limit');
    expect(
      sanitize(
        { ...base, hook_event_name: 'StopFailure', error: { type: 'billing_error', x: 1 } },
        deps,
      )?.error,
    ).toBe('billing_error');
  });

  it('빈 agent_type의 SubagentStop은 빈 문자열을 그대로 둔다', () => {
    // when
    const result = sanitize(
      { ...base, hook_event_name: 'SubagentStop', agent_id: 'a1', agent_type: '' },
      deps,
    );
    // then
    expect(result?.agentType).toBe('');
  });

  it('SessionEnd는 reason을 담는다', () => {
    // then
    expect(
      sanitize({ ...base, hook_event_name: 'SessionEnd', reason: 'prompt_input_exit' }, deps)
        ?.reason,
    ).toBe('prompt_input_exit');
  });
});
