// hook 원본 JSON → SanitizedEvent. 화이트리스트 필드만 새 객체로 복사한다.
// 근거: .dev-flow/design/04-data-privacy.md §2, §5.5, §5.6
// 해시 함수와 시각은 주입받는다. shared는 node:*를 쓰지 않기 때문이다(Java의 Clock·전략 주입과 같음).
import {
  EVENT_VERSION,
  isHookEventName,
  type BackgroundTask,
  type SanitizedEvent,
  type SendInfo,
  type SendResult,
  type ToolInfo,
} from './event.js';
import { parseEntrypoint, parsePid } from './origin.js';
import { classifyPrompt, type HashFn } from './prompt.js';
import { preview, stripControl, truncate } from './text.js';

export interface SanitizeDeps {
  now: number;
  /** CLAUDE_CODE_MESSAGING_SOCKET 값 */
  socket: string | undefined;
  /** CLAUDE_PID 값 */
  pid?: string | undefined;
  /** CLAUDE_CODE_ENTRYPOINT 값 */
  entrypoint?: string | undefined;
  hash: HashFn;
}

const ID_LIMIT = 128;
const PATH_LIMIT = 512;
const MAX_BACKGROUND_TASKS = 50;

/** 도구별로 "하는 일 한 줄"을 꺼낼 입력 필드. 목록에 없는 도구는 대상을 남기지 않는다. */
const TARGET_FIELD: Readonly<Record<string, string>> = {
  Bash: 'command',
  PowerShell: 'command',
  Read: 'file_path',
  Write: 'file_path',
  Edit: 'file_path',
  MultiEdit: 'file_path',
  NotebookEdit: 'notebook_path',
  Grep: 'pattern',
  Glob: 'pattern',
  Agent: 'description',
  Task: 'description',
  SendMessage: 'to',
};

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 자기 속성만 읽는다(__proto__ 등 상속 속성 무시). */
function field(raw: Raw, key: string): unknown {
  return Object.hasOwn(raw, key) ? raw[key] : undefined;
}

function id(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return truncate(stripControl(value).trim(), ID_LIMIT);
}

function text(value: unknown, limit?: number): string | undefined {
  return typeof value === 'string' ? preview(value, limit) : undefined;
}

export function sanitize(raw: unknown, deps: SanitizeDeps): SanitizedEvent | null {
  if (!isRecord(raw)) return null;
  const event = field(raw, 'hook_event_name');
  const sessionId = id(field(raw, 'session_id'));
  if (!isHookEventName(event) || !sessionId) return null;

  const out: SanitizedEvent = {
    v: EVENT_VERSION,
    at: deps.now,
    socket: deps.socket ? preview(deps.socket, PATH_LIMIT) : null,
    sessionId,
    event,
  };

  const optional: Partial<SanitizedEvent> = {
    promptId: id(field(raw, 'prompt_id')),
    toolUseId: id(field(raw, 'tool_use_id')),
    agentId: id(field(raw, 'agent_id')),
    agentType: id(field(raw, 'agent_type')),
    cwd: text(field(raw, 'cwd'), PATH_LIMIT),
    permissionMode: id(field(raw, 'permission_mode')),
    source: id(field(raw, 'source')),
    reason: id(field(raw, 'reason')),
    notificationType: id(field(raw, 'notification_type')),
    sessionTitle: text(field(raw, 'session_title')),
    pid: parsePid(deps.pid),
    entrypoint: parseEntrypoint(deps.entrypoint),
  };
  assignDefined(out, optional);

  if (event === 'UserPromptSubmit') out.prompt = classifyPrompt(field(raw, 'prompt'), deps.hash);
  if (event === 'Notification') assignDefined(out, { message: text(field(raw, 'message')) });
  if (event === 'Stop' || event === 'SubagentStop') {
    out.backgroundTasks = backgroundTasks(field(raw, 'background_tasks'));
  }
  if (event === 'StopFailure' || event === 'PostToolUseFailure') {
    assignDefined(out, { error: errorText(field(raw, 'error')) });
  }
  if (event === 'PostToolUseFailure') {
    const interrupt = field(raw, 'is_interrupt');
    if (typeof interrupt === 'boolean') out.isInterrupt = interrupt;
  }

  const toolName = id(field(raw, 'tool_name'));
  if (toolName) {
    const input = field(raw, 'tool_input');
    out.tool = toolInfo(toolName, input, deps.hash);
    if (toolName === 'SendMessage') {
      out.send = sendInfo(input, deps.hash);
      if (event === 'PostToolUse') {
        const result = sendResult(field(raw, 'tool_response'));
        if (result) out.sendResult = result;
      }
    }
  }

  return out;
}

function assignDefined(target: SanitizedEvent, values: Partial<SanitizedEvent>): void {
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) (target as unknown as Raw)[key] = value;
  }
}

function toolInfo(name: string, input: unknown, hash: HashFn): ToolInfo {
  const targetKey = Object.hasOwn(TARGET_FIELD, name) ? TARGET_FIELD[name] : undefined;
  const target = targetKey && isRecord(input) ? (text(field(input, targetKey)) ?? '') : '';
  return { name, target, inputHash: hash(JSON.stringify(input ?? null)) };
}

function sendInfo(input: unknown, hash: HashFn): SendInfo {
  const record = isRecord(input) ? input : {};
  const message = field(record, 'message');
  const body = typeof message === 'string' ? message.trim() : '';
  return {
    to: text(field(record, 'to')) ?? '',
    summary: text(field(record, 'summary')) ?? '',
    preview: preview(body),
    messageHash: hash(body),
  };
}

function sendResult(response: unknown): SendResult | null {
  if (!isRecord(response)) return null;
  const success = field(response, 'success') === true;
  return {
    success,
    msgId: success ? (id(field(response, 'msg_id')) ?? null) : null,
    display: text(field(response, 'display')) ?? '',
  };
}

function backgroundTasks(value: unknown): BackgroundTask[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, MAX_BACKGROUND_TASKS)
    .filter(isRecord)
    .map((task) => ({
      id: id(field(task, 'id')) ?? '',
      type: id(field(task, 'type')) ?? '',
      status: id(field(task, 'status')) ?? '',
    }));
}

function errorText(value: unknown): string | undefined {
  if (typeof value === 'string') return preview(value);
  if (isRecord(value)) return text(field(value, 'type'));
  return undefined;
}
