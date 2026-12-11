// UserPromptSubmit.prompt 분류: 사람 입력 / 백그라운드 작업 알림 / 다른 세션 메시지.
// 근거: 실측 [O-1.1][O-1.2], 설계 04-data-privacy.md §2·§5.6
// 파서는 정규식 대신 indexOf로 만들어 입력이 커도 선형 시간에 끝난다(ReDoS 방지).
import { preview } from './text.js';

/** 태그 파싱에 쓰는 최대 입력 길이 */
export const MAX_PARSE_LENGTH = 64 * 1024;

export type HashFn = (text: string) => string;

export type PromptInfo =
  | { kind: 'user'; preview: string }
  | { kind: 'task'; taskId: string; status: string }
  | {
      kind: 'message';
      from: string;
      fromName: string;
      fromMode: string;
      preview: string;
      bodyHash: string;
    };

const TASK_OPEN = '<task-notification>';
const TASK_CLOSE = '</task-notification>';
const MESSAGE_OPEN = '<cross-session-message';
const MESSAGE_CLOSE = '</cross-session-message>';
const SHORT_LIMIT = 64;

export function classifyPrompt(prompt: unknown, hash: HashFn): PromptInfo {
  if (typeof prompt !== 'string') return { kind: 'user', preview: '' };
  const text = prompt.slice(0, MAX_PARSE_LENGTH).trimStart();

  if (text.startsWith(TASK_OPEN) && text.includes(TASK_CLOSE)) {
    return {
      kind: 'task',
      taskId: preview(innerText(text, 'task-id'), SHORT_LIMIT),
      status: preview(innerText(text, 'status'), SHORT_LIMIT),
    };
  }

  if (text.startsWith(MESSAGE_OPEN)) {
    const message = parseMessage(text, hash);
    if (message) return message;
  }

  return { kind: 'user', preview: preview(prompt.slice(0, MAX_PARSE_LENGTH)) };
}

function parseMessage(text: string, hash: HashFn): PromptInfo | null {
  const openEnd = text.indexOf('>', MESSAGE_OPEN.length);
  const close = text.lastIndexOf(MESSAGE_CLOSE);
  if (openEnd < 0 || close < openEnd) return null;
  const head = text.slice(MESSAGE_OPEN.length, openEnd);
  const body = text.slice(openEnd + 1, close).trim();
  return {
    kind: 'message',
    from: preview(attribute(head, 'from')),
    fromName: preview(attribute(head, 'from-name'), SHORT_LIMIT),
    fromMode: preview(attribute(head, 'from-mode'), SHORT_LIMIT),
    preview: preview(body),
    bodyHash: hash(body),
  };
}

/** `<name>값</name>`의 값. 없으면 빈 문자열. */
function innerText(text: string, name: string): string {
  const open = `<${name}>`;
  const start = text.indexOf(open);
  if (start < 0) return '';
  const end = text.indexOf(`</${name}>`, start + open.length);
  return end < 0 ? '' : text.slice(start + open.length, end);
}

/** 여는 태그 안의 ` name="값"` 값. 없으면 빈 문자열. */
function attribute(head: string, name: string): string {
  const key = ` ${name}="`;
  const start = head.indexOf(key);
  if (start < 0) return '';
  const end = head.indexOf('"', start + key.length);
  return end < 0 ? '' : head.slice(start + key.length, end);
}
