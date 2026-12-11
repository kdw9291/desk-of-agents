// OfficeView → SceneModel. 서버는 매번 전체 상태를 보내므로 "방금 일어난 일"(새 메시지,
// ListAgents 호출)은 이전 뷰와 비교해 찾는다. 이 비교 상태는 스킨과 무관하게 여기서만 가진다.
// 그래서 스킨을 바꿔도 날아가던 메시지나 연출이 끊기지 않는다.
import {
  SESSION_STATUSES,
  type HistoryView,
  type MessageView,
  type OfficeView,
  type SessionView,
} from '../../shared/view.js';
import { activityText, WAIT_VERY_LONG_MS, waitLevel } from '../format.js';
import { arrange, DEFAULT_ARRANGEMENT, type Arrangement } from './arrange.js';
import type {
  FlightModel,
  LinkModel,
  NoteModel,
  SceneModel,
  StationModel,
  SummaryModel,
} from './model.js';

export const FLIGHT_MS = 1600;
/** 한꺼번에 온 메시지의 출발 간격 */
export const FLIGHT_STAGGER_MS = 400;
/** 아직 끝나지 않은 비행 상한. 재연결 등으로 몰려 오면 넘친 것은 날리지 않는다 */
export const MAX_QUEUED_FLIGHTS = 6;
/** 답할 수 없게 된 쪽지를 책상에 남겨 두는 시간 */
export const CANNOT_REPLY_NOTE_MS = 60 * 60_000;
export const LOOK_AROUND_MS = 1500;
const LIST_AGENTS_TOOL = 'ListAgents';

export class SceneBuilder {
  private view: OfficeView | null = null;
  private readonly seenMessages = new Set<string>();
  private flights: FlightModel[] = [];
  /** 마지막으로 예약한 비행의 출발 시각 */
  private lastStart = Number.NEGATIVE_INFINITY;
  /** 세션별 마지막으로 본 (도구 이름, 마지막 이벤트 시각) — 새 ListAgents 호출 판정 */
  private readonly lastToolMark = new Map<string, string>();
  private readonly lookAround = new Map<string, number>();
  private arrangement: Arrangement = DEFAULT_ARRANGEMENT;

  /** 정렬·숨기기를 바꾼다. 숨긴 세션은 책상이 없으므로 그 세션과의 메시지는 문으로 드나든다 */
  setArrangement(arrangement: Arrangement): void {
    this.arrangement = arrangement;
  }

  /** 새 뷰를 받아 변화(새 메시지, 새 ListAgents 호출)를 기록한다 */
  update(view: OfficeView, now: number): void {
    const first = this.view === null;
    const stationIds = new Set(arrange(view.sessions, this.arrangement).map((s) => s.id));

    for (const message of view.messages) {
      if (this.seenMessages.has(message.id)) continue;
      this.seenMessages.add(message.id);
      if (first) continue;
      const fromId = onScreen(message.from.sessionId, stationIds);
      const toId = onScreen(message.to.sessionId, stationIds);
      // 양쪽 다 화면에 없으면 보여 줄 곳이 없다. 한쪽만 없으면 그쪽은 문(null)이다.
      if (fromId === null && toId === null) continue;
      const alive = this.flights.filter((f) => now - f.startedAt < f.durationMs).length;
      if (alive >= MAX_QUEUED_FLIGHTS) continue;
      const isReply = view.messages.some(
        (m) =>
          m.id !== message.id &&
          m.from.sessionId !== null &&
          m.from.sessionId === message.to.sessionId &&
          m.to.sessionId === message.from.sessionId &&
          (m.sentAt ?? 0) <= (message.sentAt ?? Number.MAX_SAFE_INTEGER),
      );
      const startedAt = Math.max(now, this.lastStart + FLIGHT_STAGGER_MS);
      this.lastStart = startedAt;
      this.flights.push({
        messageId: message.id,
        fromId,
        toId,
        kind: isReply ? 'reply' : 'send',
        failed: message.sendResult === 'failed',
        startedAt,
        durationMs: FLIGHT_MS,
      });
    }

    for (const session of view.sessions) {
      const mark = `${session.lastTool?.name ?? ''}@${session.lastEventAt ?? ''}`;
      const previous = this.lastToolMark.get(session.id);
      this.lastToolMark.set(session.id, mark);
      if (!first && previous !== mark && session.lastTool?.name === LIST_AGENTS_TOOL) {
        this.lookAround.set(session.id, now + LOOK_AROUND_MS);
      }
    }
    for (const id of [...this.lastToolMark.keys()]) {
      if (!stationIds.has(id)) {
        this.lastToolMark.delete(id);
        this.lookAround.delete(id);
      }
    }
    this.view = view;
  }

  /** now 시점의 장면. 끝난 비행·연출은 여기서 정리한다 */
  scene(now: number): SceneModel {
    this.flights = this.flights.filter((f) => now - f.startedAt < f.durationMs);
    for (const [id, until] of this.lookAround) if (until <= now) this.lookAround.delete(id);
    const sessions = this.view?.sessions ?? [];
    const messages = this.view?.messages ?? [];
    const notes = notesBySession(messages, now);
    const visible = arrange(sessions, this.arrangement);
    const links = linksBySession(messages, new Set(visible.map((s) => s.id)));
    const all = sessions.map((s) => ({
      ...this.station(s, now),
      notes: notes.get(s.id) ?? [],
      links: links.get(s.id) ?? [],
    }));
    const stations = arrange(all, this.arrangement);
    return {
      stations,
      flights: [...this.flights],
      summary: summarize(
        all,
        all.length - stations.length,
        countDoneToday(this.view?.history ?? [], now),
      ),
    };
  }

  private station(session: SessionView, now: number): Omit<StationModel, 'notes' | 'links'> {
    const waited =
      session.status === 'needs_input' && session.needsInputSince !== null
        ? Math.max(0, now - session.needsInputSince)
        : 0;
    return {
      id: session.id,
      name: session.name,
      cwd: session.cwd,
      status: session.status,
      activity: activityText(session),
      tool: session.status === 'needs_input' ? session.pending : session.lastTool,
      error: session.status === 'failed' ? session.error : null,
      waitLevel: waitLevel(session, now),
      waitedMs: waited,
      waitRatio: Math.min(1, waited / WAIT_VERY_LONG_MS),
      helpers: session.subagents
        .filter((a) => a.status === 'running')
        .map((a) => ({ id: a.id, type: a.type, needsInput: a.needsInput, tool: a.lastTool })),
      unanswered: session.unanswered,
      vanished: session.status === 'ended' && session.endedReason === 'vanished',
      lookAroundUntil: this.lookAround.get(session.id) ?? null,
    };
  }
}

function onScreen(id: string | null, stationIds: ReadonlySet<string>): string | null {
  return id !== null && stationIds.has(id) ? id : null;
}

/** 세션별 책상 위 쪽지. 실패한 송신과 답한 메시지는 빼고, 답할 수 없는 것은 잠시만 둔다 */
function notesBySession(messages: readonly MessageView[], now: number): Map<string, NoteModel[]> {
  const result = new Map<string, NoteModel[]>();
  for (const m of messages) {
    const to = m.to.sessionId;
    if (to === null || m.sendResult === 'failed') continue;
    let kind: NoteModel['kind'];
    if (m.reply === 'awaiting') kind = m.receivedAt === null ? 'undelivered' : 'awaiting';
    else if (m.reply === 'cannot_reply') {
      if (now - (m.sentAt ?? m.receivedAt ?? now) >= CANNOT_REPLY_NOTE_MS) continue;
      kind = 'cannot_reply';
    } else continue;
    const list = result.get(to) ?? [];
    list.push({
      messageId: m.id,
      fromName: m.from.name,
      summary: m.summary || m.preview,
      kind,
      sentAt: m.sentAt,
    });
    result.set(to, list);
  }
  for (const list of result.values()) {
    list.sort((x, y) => (x.sentAt ?? 0) - (y.sentAt ?? 0));
  }
  return result;
}

/** 답을 기다리는 메시지로 이어진 화면 안 책상 쌍 */
function linksBySession(
  messages: readonly MessageView[],
  stationIds: ReadonlySet<string>,
): Map<string, LinkModel[]> {
  const result = new Map<string, LinkModel[]>();
  const add = (id: string, link: LinkModel): void => {
    const list = result.get(id) ?? [];
    if (!list.some((l) => l.peerId === link.peerId && l.direction === link.direction)) {
      list.push(link);
    }
    result.set(id, list);
  };
  for (const m of messages) {
    const from = onScreen(m.from.sessionId, stationIds);
    const to = onScreen(m.to.sessionId, stationIds);
    if (from === null || to === null || m.reply !== 'awaiting' || m.sendResult === 'failed') {
      continue;
    }
    add(from, { peerId: to, direction: 'out' });
    add(to, { peerId: from, direction: 'in' });
  }
  return result;
}

/** 이력에서 오늘(현지 자정 이후) 완료 항목 수 */
export function countDoneToday(history: readonly HistoryView[], now: number): number {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  return history.filter((h) => h.kind === 'done' && h.at >= midnight).length;
}

export function summarize(
  stations: readonly StationModel[],
  hidden = 0,
  doneToday = 0,
): SummaryModel {
  const counts = Object.fromEntries(SESSION_STATUSES.map((s) => [s, 0])) as SummaryModel['counts'];
  let unanswered = 0;
  for (const station of stations) {
    counts[station.status] += 1;
    unanswered += station.unanswered;
  }
  return { total: stations.length, counts, unanswered, hidden, doneToday };
}
