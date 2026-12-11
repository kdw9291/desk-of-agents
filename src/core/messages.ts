// 세션 간 메시지 연결. 송신 기록(PostToolUse SendMessage)과 수신 기록(UserPromptSubmit
// <cross-session-message>)을 순서와 상관없이 짝짓고, 답장·상대 종료를 판정한다.
// 근거: .dev-flow/design/03-messages.md
import type { SanitizedEvent } from '../shared/event.js';
import type { PromptInfo } from '../shared/prompt.js';
import type { ReplyState, SendResultKind } from '../shared/view.js';
import { MAX_MESSAGES, PAIR_WINDOW_MS } from './constants.js';
import { displayName, type SessionFacts } from './facts.js';

export interface MessageRecord {
  id: string;
  fromSession: string | null;
  fromName: string;
  toSession: string | null;
  toName: string;
  summary: string;
  preview: string;
  bodyHash: string;
  sentAt: number | null;
  receivedAt: number | null;
  sendResult: SendResultKind;
  failReason: string | null;
  reply: ReplyState;
  repliedBy: string | null;
}

export interface MessageContext {
  sessions: ReadonlyMap<string, SessionFacts>;
  /** 메시지 주소(uds: 접두사 없음) → session_id */
  addresses: ReadonlyMap<string, string>;
}

type ReceivedMessage = Extract<PromptInfo, { kind: 'message' }>;

const UDS_PREFIX = 'uds:';

export function normalizeAddress(address: string): string {
  return address.startsWith(UDS_PREFIX) ? address.slice(UDS_PREFIX.length) : address;
}

/** `lab-b [aea02b]` → `lab-b`. ref는 session_id와 관계없어 쓰지 않는다 [O-1.2] */
export function stripRef(name: string): string {
  const open = name.lastIndexOf(' [');
  return open > 0 && name.endsWith(']') ? name.slice(0, open) : name;
}

/** 주소 우선, 이름 보조. 같은 이름이 둘 이상이면 연결하지 않는다(틀린 화살표보다 미상이 낫다). */
export function resolveSession(ctx: MessageContext, ref: string): string | null {
  if (!ref) return null;
  const byAddress = ctx.addresses.get(normalizeAddress(ref));
  if (byAddress) return byAddress;
  if (ref.startsWith(UDS_PREFIX)) return null;
  const name = stripRef(ref);
  const matches = [...ctx.sessions.values()].filter(
    (s) => !s.ended && (s.title === name || s.agentName === name),
  );
  return matches.length === 1 && matches[0] ? matches[0].id : null;
}

function nameOf(ctx: MessageContext, sessionId: string | null, fallback: string): string {
  const facts = sessionId ? ctx.sessions.get(sessionId) : undefined;
  return facts ? displayName(facts) : fallback;
}

function within(a: number | null, b: number): boolean {
  return a !== null && Math.abs(a - b) <= PAIR_WINDOW_MS;
}

/** 송신자가 성공적으로 보냈으므로, 상대가 송신자에게 보낸 미답 메시지를 모두 해소한다. */
function resolveReplies(
  messages: MessageRecord[],
  from: string,
  to: string,
  replyId: string,
  at: number,
): MessageRecord[] {
  return messages.map((m) =>
    m.reply === 'awaiting' &&
    m.fromSession === to &&
    m.toSession === from &&
    (m.sentAt ?? m.receivedAt ?? at) < at
      ? { ...m, reply: 'replied', repliedBy: replyId }
      : m,
  );
}

export function onSend(
  messages: readonly MessageRecord[],
  ctx: MessageContext,
  sender: SessionFacts,
  e: SanitizedEvent,
): readonly MessageRecord[] {
  if (!e.send || !e.sendResult) return messages;
  const toSession = resolveSession(ctx, e.send.to);
  const toName = nameOf(ctx, toSession, stripRef(e.send.to));
  const senderName = displayName(sender);
  const id = e.sendResult.msgId ?? `send:${sender.id}:${e.at}:${e.send.messageHash}`;

  if (!e.sendResult.success) {
    return cap([
      ...messages,
      {
        id,
        fromSession: sender.id,
        fromName: senderName,
        toSession,
        toName,
        summary: e.send.summary,
        preview: e.send.preview,
        bodyHash: e.send.messageHash,
        sentAt: e.at,
        receivedAt: null,
        sendResult: 'failed',
        failReason: e.sendResult.display || null,
        reply: 'not_applicable',
        repliedBy: null,
      },
    ]);
  }

  const list = [...messages];
  // 수신 기록이 먼저 와 있을 수 있다(받는 쪽 이벤트가 먼저 도착).
  const index = list.findIndex(
    (m) =>
      m.sentAt === null &&
      m.bodyHash === e.send?.messageHash &&
      (m.fromSession === sender.id || (m.fromSession === null && m.fromName === senderName)) &&
      (toSession === null || m.toSession === toSession) &&
      within(m.receivedAt, e.at),
  );
  const paired = index >= 0 ? list[index] : undefined;
  const record: MessageRecord = {
    id,
    fromSession: sender.id,
    fromName: senderName,
    toSession: paired?.toSession ?? toSession,
    toName: paired ? paired.toName : toName,
    summary: e.send.summary,
    preview: e.send.preview,
    bodyHash: e.send.messageHash,
    sentAt: e.at,
    receivedAt: paired?.receivedAt ?? null,
    sendResult: 'sent',
    failReason: null,
    reply: paired?.reply ?? 'awaiting',
    repliedBy: paired?.repliedBy ?? null,
  };
  if (paired) list[index] = record;
  else list.push(record);
  const target = record.toSession;
  return cap(target ? resolveReplies(list, sender.id, target, id, e.at) : list);
}

export function onReceive(
  messages: readonly MessageRecord[],
  ctx: MessageContext,
  receiver: SessionFacts,
  e: SanitizedEvent,
  prompt: ReceivedMessage,
): readonly MessageRecord[] {
  const fromSession = resolveSession(ctx, prompt.from) ?? resolveSession(ctx, prompt.fromName);
  const list = [...messages];
  const index = list.findIndex(
    (m) =>
      m.receivedAt === null &&
      m.sendResult === 'sent' &&
      m.bodyHash === prompt.bodyHash &&
      (fromSession === null || m.fromSession === fromSession) &&
      (m.toSession === null || m.toSession === receiver.id) &&
      within(m.sentAt, e.at),
  );
  const paired = index >= 0 ? list[index] : undefined;
  if (paired) {
    list[index] = {
      ...paired,
      receivedAt: e.at,
      toSession: receiver.id,
      toName: displayName(receiver),
    };
    return list;
  }
  // 보낸 쪽 기록이 없음: 보낸 세션에 hook이 없거나 서버가 늦게 켜짐. 송신 기록이 나중에 오면 짝지어진다.
  list.push({
    id: `recv:${receiver.id}:${e.at}:${prompt.bodyHash}`,
    fromSession,
    fromName: nameOf(ctx, fromSession, prompt.fromName),
    toSession: receiver.id,
    toName: displayName(receiver),
    summary: '',
    preview: prompt.preview,
    bodyHash: prompt.bodyHash,
    sentAt: null,
    receivedAt: e.at,
    sendResult: 'unknown',
    failReason: null,
    reply: 'awaiting',
    repliedBy: null,
  });
  // 받았다는 것은 보낸 쪽이 성공적으로 보냈다는 뜻이므로 답장 판정에도 쓴다.
  const replied = fromSession
    ? resolveReplies(list, fromSession, receiver.id, list[list.length - 1]?.id ?? '', e.at)
    : list;
  return cap(replied);
}

/** 한쪽이 종료되면 그 세션과 관련된 미답 메시지는 더 이상 답할 수 없다. */
export function onEnded(
  messages: readonly MessageRecord[],
  sessionId: string,
): readonly MessageRecord[] {
  if (!messages.some((m) => m.reply === 'awaiting' && involves(m, sessionId))) return messages;
  return messages.map((m) =>
    m.reply === 'awaiting' && involves(m, sessionId) ? { ...m, reply: 'cannot_reply' } : m,
  );
}

function involves(m: MessageRecord, sessionId: string): boolean {
  return m.fromSession === sessionId || m.toSession === sessionId;
}

/** 이 세션 앞으로 온, 아직 답하지 않은 메시지 수 */
export function unansweredCount(messages: readonly MessageRecord[], sessionId: string): number {
  return messages.filter(
    (m) => m.toSession === sessionId && m.reply === 'awaiting' && m.sendResult !== 'failed',
  ).length;
}

/** 개수 상한: 답이 끝난 오래된 기록부터 버린다. */
function cap(messages: MessageRecord[]): MessageRecord[] {
  if (messages.length <= MAX_MESSAGES) return messages;
  const overflow = messages.length - MAX_MESSAGES;
  const settled = messages.filter((m) => m.reply !== 'awaiting').slice(0, overflow);
  const drop = new Set(settled);
  const rest = messages.filter((m) => !drop.has(m));
  return rest.length > MAX_MESSAGES ? rest.slice(rest.length - MAX_MESSAGES) : rest;
}
