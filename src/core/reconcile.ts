// `claude agents --json` 관찰로 hook의 빈틈(Esc 중단, 승인 후 ❗, 비정상 종료)을 보정한다.
// 근거: .dev-flow/design/02-state-machine.md §4 reconcile 행, 01-architecture.md §2.5
import { PERMISSION_SETTLE_MS, RECONCILE_GRACE_MS } from './constants.js';
import { isBusy } from './derive.js';
import { newSession, type SessionFacts } from './facts.js';
import { UNKNOWN_PERMISSION_KEY, withNeedsInputSince } from './session.js';

/** agents --json 한 항목에서 쓰는 값만 추린 관찰 결과(검증은 서버가 한다) */
export interface AgentObservation {
  sessionId: string;
  name: string | null;
  cwd: string | null;
  /** 대화형·백그라운드 공통 */
  status: 'busy' | 'idle' | 'waiting' | null;
  /** 백그라운드 세션만 있는 값 */
  backgroundState: 'working' | 'done' | null;
  /** 세션 프로세스 번호. hook에서 못 받은 세션의 보조 값 */
  pid?: number | null;
}

export function reconcileSession(
  prev: SessionFacts,
  obs: AgentObservation | undefined,
  now: number,
): SessionFacts {
  if (prev.ended) return prev;

  if (!obs) {
    // 목록에서 사라짐 → 비정상 종료. 목록에서 본 적 있는 세션만(목록에 안 나오는 종류 오판 방지).
    if (!prev.seenByReconciler || withinGrace(prev, now)) return prev;
    return {
      ...prev,
      turnOpen: false,
      openTools: new Map(),
      pendingPermissions: [],
      pendingElicitationSince: null,
      backgroundRunning: 0,
      needsInputSince: null,
      ended: { reason: 'vanished', at: now },
      subagents: new Map(),
    };
  }

  let f: SessionFacts = {
    ...prev,
    confirmedAt: now,
    restored: false,
    seenByReconciler: true,
    agentName: obs.name ?? prev.agentName,
    cwd: prev.cwd ?? obs.cwd,
    pid: prev.pid ?? obs.pid ?? null,
  };
  // 마지막 이벤트 직후의 관찰은 hook보다 늦은 정보일 수 있어 보정에 쓰지 않는다.
  if (withinGrace(prev, now)) return f;

  f = correctByStatus(f, obs, now);
  if (obs.backgroundState === 'done' && (f.backgroundRunning > 0 || f.turnOpen)) {
    f = {
      ...f,
      backgroundRunning: 0,
      turnOpen: false,
      openTools: new Map(),
      turnEndedAt: f.turnOpen ? now : f.turnEndedAt,
    };
  }
  return withNeedsInputSince(f, now);
}

export function sessionFromObservation(obs: AgentObservation, now: number): SessionFacts {
  const base: SessionFacts = {
    ...newSession(obs.sessionId, now),
    agentName: obs.name,
    cwd: obs.cwd,
    confirmedAt: now,
    seenByReconciler: true,
    turnOpen: obs.status === 'busy' || obs.backgroundState === 'working',
  };
  return withNeedsInputSince(correctByStatus(base, obs, now), now);
}

function correctByStatus(f: SessionFacts, obs: AgentObservation, now: number): SessionFacts {
  switch (obs.status) {
    case 'idle': {
      // Esc 중단: 이벤트 없이 턴이 끝났다. 권한 대기는 남긴다(거부 뒤에도 실제로 입력을 기다리는 중).
      if (!f.turnOpen && f.openTools.size === 0) return f;
      return { ...f, turnOpen: false, openTools: new Map(), interrupted: true, turnEndedAt: now };
    }
    case 'busy': {
      // 승인 뒤 실행 중: 오래된 권한 대기를 푼다. hook을 놓쳐 쉬는 것으로 보이면 작업 중으로.
      const pendingPermissions = f.pendingPermissions.filter(
        (p) => now - p.since < PERMISSION_SETTLE_MS,
      );
      const next = { ...f, pendingPermissions };
      return isBusy(next) ? next : { ...next, turnOpen: true };
    }
    case 'waiting': {
      if (f.pendingPermissions.length > 0 || f.pendingElicitationSince !== null) return f;
      const unknown = {
        key: UNKNOWN_PERMISSION_KEY,
        name: '',
        target: '',
        since: now,
        agentId: null,
      };
      return { ...f, pendingPermissions: [unknown] };
    }
    default:
      return f;
  }
}

function withinGrace(f: SessionFacts, now: number): boolean {
  return f.lastEventAt !== null && now - f.lastEventAt < RECONCILE_GRACE_MS;
}
