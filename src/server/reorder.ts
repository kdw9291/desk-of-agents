// 세션별 정렬 버퍼. async hook은 도착 순서가 뒤바뀔 수 있어(실측 6ms) 잠깐 모았다가
// collector가 찍은 시각(at) 순으로 내보낸다. 근거: 02-state-machine.md §6
import type { SanitizedEvent } from '../shared/event.js';

export const REORDER_WINDOW_MS = 250;

interface Pending {
  event: SanitizedEvent;
  arrivedAt: number;
  seq: number;
}

export class ReorderBuffer {
  private readonly pending: Pending[] = [];
  private seq = 0;

  constructor(private readonly windowMs = REORDER_WINDOW_MS) {}

  push(event: SanitizedEvent, now: number): void {
    this.pending.push({ event, arrivedAt: now, seq: this.seq++ });
  }

  get size(): number {
    return this.pending.length;
  }

  /**
   * 도착한 지 windowMs가 지난 이벤트를 내보낸다. 내보낼 때는 같은 세션에서 아직 기다리는
   * 이벤트 중 시각이 더 이른 것도 함께 내보내 세션 안의 순서를 지킨다.
   */
  flush(now: number, force = false): SanitizedEvent[] {
    const ready = new Set<Pending>();
    for (const p of this.pending) {
      if (force || now - p.arrivedAt >= this.windowMs) ready.add(p);
    }
    if (ready.size === 0) return [];
    for (const p of [...ready]) {
      for (const q of this.pending) {
        if (q.event.sessionId === p.event.sessionId && q.event.at <= p.event.at) ready.add(q);
      }
    }
    const out = [...ready].sort((a, b) => a.event.at - b.event.at || a.seq - b.seq);
    const remaining = this.pending.filter((p) => !ready.has(p));
    this.pending.length = 0;
    this.pending.push(...remaining);
    return out.map((p) => p.event);
  }
}
