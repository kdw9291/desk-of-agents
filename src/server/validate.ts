// POST /events 본문 검증. collector가 이미 정리했더라도 서버는 받은 데이터를 믿지 않는다.
// 스키마에 맞는 필드만 새 객체로 복사하고, 문자열은 다시 제어 문자 제거·길이 제한을 건다.
// 근거: .dev-flow/design/04-data-privacy.md §5.6(프로토타입 오염, 변조된 입력)
import {
  EVENT_VERSION,
  isHookEventName,
  type BackgroundTask,
  type SanitizedEvent,
  type SendInfo,
  type SendResult,
  type ToolInfo,
} from '../shared/event.js';
import { parseEntrypoint, parsePid } from '../shared/origin.js';
import type { PromptInfo } from '../shared/prompt.js';
import { preview } from '../shared/text.js';

type Raw = Record<string, unknown>;

const ID_LIMIT = 128;
const PATH_LIMIT = 512;
const MAX_TASKS = 50;

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function get(raw: Raw, key: string): unknown {
  return Object.hasOwn(raw, key) ? raw[key] : undefined;
}

function str(raw: Raw, key: string, limit = 120): string | undefined {
  const value = get(raw, key);
  return typeof value === 'string' ? preview(value, limit) : undefined;
}

function req(raw: Raw, key: string, limit = 120): string {
  return str(raw, key, limit) ?? '';
}

export function parseIncomingEvent(body: unknown): SanitizedEvent | null {
  if (!isRecord(body) || get(body, 'v') !== EVENT_VERSION) return null;
  const at = get(body, 'at');
  const event = get(body, 'event');
  const sessionId = str(body, 'sessionId', ID_LIMIT);
  if (typeof at !== 'number' || !Number.isFinite(at) || !isHookEventName(event) || !sessionId) {
    return null;
  }
  const socket = str(body, 'socket', PATH_LIMIT);
  const out: SanitizedEvent = { v: EVENT_VERSION, at, socket: socket || null, sessionId, event };

  const strings: [keyof SanitizedEvent, number][] = [
    ['promptId', ID_LIMIT],
    ['toolUseId', ID_LIMIT],
    ['agentId', ID_LIMIT],
    ['agentType', ID_LIMIT],
    ['cwd', PATH_LIMIT],
    ['permissionMode', ID_LIMIT],
    ['source', ID_LIMIT],
    ['reason', ID_LIMIT],
    ['notificationType', ID_LIMIT],
    ['sessionTitle', 120],
    ['error', 120],
    ['message', 120],
  ];
  const target = out as unknown as Raw;
  for (const [key, limit] of strings) {
    const value = str(body, key, limit);
    if (value !== undefined) target[key] = value;
  }

  const pid = parsePid(get(body, 'pid'));
  if (pid !== undefined) out.pid = pid;
  const entrypoint = parseEntrypoint(get(body, 'entrypoint'));
  if (entrypoint !== undefined) out.entrypoint = entrypoint;

  const isInterrupt = get(body, 'isInterrupt');
  if (typeof isInterrupt === 'boolean') out.isInterrupt = isInterrupt;

  const prompt = parsePrompt(get(body, 'prompt'));
  if (prompt) out.prompt = prompt;
  const tool = parseTool(get(body, 'tool'));
  if (tool) out.tool = tool;
  const send = parseSend(get(body, 'send'));
  if (send) out.send = send;
  const sendResult = parseSendResult(get(body, 'sendResult'));
  if (sendResult) out.sendResult = sendResult;
  const tasks = get(body, 'backgroundTasks');
  if (Array.isArray(tasks)) out.backgroundTasks = parseTasks(tasks);
  return out;
}

function parsePrompt(value: unknown): PromptInfo | null {
  if (!isRecord(value)) return null;
  switch (get(value, 'kind')) {
    case 'user':
      return { kind: 'user', preview: req(value, 'preview') };
    case 'task':
      return { kind: 'task', taskId: req(value, 'taskId', 64), status: req(value, 'status', 64) };
    case 'message':
      return {
        kind: 'message',
        from: req(value, 'from', PATH_LIMIT),
        fromName: req(value, 'fromName', 64),
        fromMode: req(value, 'fromMode', 64),
        preview: req(value, 'preview'),
        bodyHash: req(value, 'bodyHash', 64),
      };
    default:
      return null;
  }
}

function parseTool(value: unknown): ToolInfo | null {
  if (!isRecord(value)) return null;
  const name = str(value, 'name', ID_LIMIT);
  if (!name) return null;
  return { name, target: req(value, 'target'), inputHash: req(value, 'inputHash', 64) };
}

function parseSend(value: unknown): SendInfo | null {
  if (!isRecord(value)) return null;
  return {
    to: req(value, 'to'),
    summary: req(value, 'summary'),
    preview: req(value, 'preview'),
    messageHash: req(value, 'messageHash', 64),
  };
}

function parseSendResult(value: unknown): SendResult | null {
  if (!isRecord(value)) return null;
  const success = get(value, 'success') === true;
  return {
    success,
    msgId: success ? (str(value, 'msgId', ID_LIMIT) ?? null) : null,
    display: req(value, 'display'),
  };
}

function parseTasks(values: unknown[]): BackgroundTask[] {
  return values
    .slice(0, MAX_TASKS)
    .filter(isRecord)
    .map((t) => ({
      id: req(t, 'id', ID_LIMIT),
      type: req(t, 'type', ID_LIMIT),
      status: req(t, 'status', ID_LIMIT),
    }));
}
