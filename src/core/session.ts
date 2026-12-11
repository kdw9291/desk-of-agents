// hook 이벤트 하나를 세션 사실에 반영한다(순수 함수, 입력을 바꾸지 않음).
// 근거: .dev-flow/design/02-state-machine.md §4 매핑표, §6 순서·늦은 이벤트
import type { SanitizedEvent } from '../shared/event.js';
import { MAX_SUBAGENTS, MAX_TOMBSTONES } from './constants.js';
import { hasPendingInput } from './derive.js';
import type { PendingPermission, SessionFacts, Subagent, ToolRef } from './facts.js';

/** 출처를 모르는 권한 대기(알림·reconcile로만 안 경우)의 키 */
export const UNKNOWN_PERMISSION_KEY = 'unknown';

export function permissionKey(event: SanitizedEvent): string {
  return event.tool ? `${event.tool.name}:${event.tool.inputHash}` : UNKNOWN_PERMISSION_KEY;
}

/** 이전 턴에서 늦게 도착한 이벤트인가(현재 턴 시작보다 이른 다른 prompt_id) */
export function isLateFromPreviousTurn(facts: SessionFacts, event: SanitizedEvent): boolean {
  return (
    event.promptId !== undefined &&
    facts.promptId !== null &&
    event.promptId !== facts.promptId &&
    facts.turnStartedAt !== null &&
    event.at < facts.turnStartedAt
  );
}

export function applyEvent(prev: SessionFacts, event: SanitizedEvent): SessionFacts {
  let f: SessionFacts = {
    ...prev,
    lastEventAt: Math.max(prev.lastEventAt ?? 0, event.at),
    restored: false,
  };
  if (event.socket) f.messagingAddress = event.socket;
  if (event.cwd) f.cwd = event.cwd;
  if (event.permissionMode) f.permissionMode = event.permissionMode;
  if (event.sessionTitle) f.title = event.sessionTitle;
  if (event.pid !== undefined) f.pid = event.pid;
  if (event.entrypoint !== undefined) f.entrypoint = event.entrypoint;
  if (
    event.event === 'UserPromptSubmit' ||
    (event.event === 'SessionStart' && event.source === 'resume')
  ) {
    f.prompted = true;
  }

  // 종료된 세션은 새 시작·새 입력으로만 되살아난다. 그 밖의 늦은 이벤트는 상태에 반영하지 않는다.
  if (f.ended && event.event !== 'SessionStart' && event.event !== 'UserPromptSubmit') return f;
  if (event.event !== 'UserPromptSubmit' && isLateFromPreviousTurn(f, event)) return f;

  f = HANDLERS[event.event](f, event);
  return withNeedsInputSince(f, event.at);
}

type Handler = (f: SessionFacts, e: SanitizedEvent) => SessionFacts;

const HANDLERS: Record<SanitizedEvent['event'], Handler> = {
  SessionStart(f, e) {
    // compact는 턴 중간(자동 compact)에도 오므로 턴을 정리하지 않는다.
    if (e.source === 'compact') return f;
    return { ...closeTurn(f), turnEndedAt: null, interrupted: false, failure: null, ended: null };
  },

  UserPromptSubmit(f, e) {
    if (f.turnStartedAt !== null && e.at < f.turnStartedAt) return f; // 더 오래된 입력
    // 이전 턴의 잔여 사실 정리: Esc·거부는 이벤트가 없고 다음 입력이 유일한 신호다.
    return {
      ...f,
      turnOpen: true,
      promptId: e.promptId ?? null,
      turnStartedAt: e.at,
      openTools: new Map(),
      pendingPermissions: [],
      pendingElicitationSince: null,
      failure: null,
      interrupted: false,
      ended: null,
      lastPrompt: e.prompt ?? null,
    };
  },

  PreToolUse(f, e) {
    if (!e.tool || !e.toolUseId || f.tombstones.includes(e.toolUseId)) return f;
    const ref = toolRef(e);
    if (e.agentId) return touchSubagent(f, e, ref);
    const openTools = new Map(f.openTools);
    openTools.set(e.toolUseId, { ...ref, toolUseId: e.toolUseId, startedAt: e.at });
    return { ...f, openTools, turnOpen: true, lastTool: ref };
  },

  PermissionRequest(f, e) {
    const ref = toolRef(e);
    const pending: PendingPermission = {
      ...ref,
      key: permissionKey(e),
      since: e.at,
      agentId: e.agentId ?? null,
    };
    return { ...f, pendingPermissions: [...f.pendingPermissions, pending] };
  },

  PostToolUse: closeTool,
  PostToolUseFailure: closeTool,

  PermissionDenied(f, e) {
    return closeTool(f, e);
  },

  Notification(f, e) {
    switch (e.notificationType) {
      case 'permission_prompt':
        // 보조 신호: 서버가 대기 도중 켜졌으면 PermissionRequest를 못 봤을 수 있다.
        if (f.pendingPermissions.length > 0) return f;
        return { ...f, pendingPermissions: [unknownPermission(e.at)] };
      case 'elicitation_dialog':
      case 'elicitation_url_dialog':
        return { ...f, pendingElicitationSince: f.pendingElicitationSince ?? e.at };
      case 'elicitation_complete':
      case 'elicitation_response':
        return { ...f, pendingElicitationSince: null };
      case 'idle_prompt':
        // Stop을 놓친 경우의 보조 신호. 진행 중인 도구·대기가 있으면 믿지 않는다.
        if (!f.turnOpen || f.openTools.size > 0 || hasPendingInput(f)) return f;
        return { ...f, turnOpen: false, turnEndedAt: e.at };
      default:
        return f;
    }
  },

  Stop(f, e) {
    const running = (e.backgroundTasks ?? []).filter((t) => t.status === 'running').length;
    return {
      ...closeTurn(f),
      backgroundRunning: running,
      turnEndedAt: e.at,
      interrupted: false,
      pendingElicitationSince: null,
    };
  },

  StopFailure(f, e) {
    return {
      ...closeTurn(f),
      turnEndedAt: e.at,
      failure: { error: e.error ?? 'unknown' },
      pendingElicitationSince: null,
    };
  },

  SubagentStart(f, e) {
    if (!e.agentId || !e.agentType) return f;
    return upsertSubagent(f, e.agentId, e.at, (s) => ({ ...s, type: e.agentType ?? s.type }));
  },

  SubagentStop(f, e) {
    // agent_type이 빈 SubagentStop은 대화형 세션 내부 작업이라 무시한다 [O-1.5].
    if (!e.agentId || !e.agentType) return f;
    return upsertSubagent(f, e.agentId, e.at, (s) => ({
      ...s,
      type: e.agentType ?? s.type,
      status: 'finished',
      finishedAt: e.at,
    }));
  },

  SessionEnd(f, e) {
    return {
      ...closeTurn(f),
      backgroundRunning: 0,
      ended: { reason: e.reason ?? 'unknown', at: e.at },
      subagents: new Map(),
    };
  },
};

function toolRef(e: SanitizedEvent): ToolRef {
  return { name: e.tool?.name ?? '', target: e.tool?.target ?? '' };
}

function unknownPermission(at: number): PendingPermission {
  return { key: UNKNOWN_PERMISSION_KEY, name: '', target: '', since: at, agentId: null };
}

function closeTurn(f: SessionFacts): SessionFacts {
  return { ...f, turnOpen: false, openTools: new Map(), pendingPermissions: [] };
}

function closeTool(f: SessionFacts, e: SanitizedEvent): SessionFacts {
  const key = permissionKey(e);
  // 같은 키의 대기 하나와, 출처 미상 대기를 모두 해제한다(도구가 끝났다 = 승인됐다).
  let removed = false;
  const pendingPermissions = f.pendingPermissions.filter((p) => {
    if (p.key === UNKNOWN_PERMISSION_KEY) return false;
    if (!removed && p.key === key) {
      removed = true;
      return false;
    }
    return true;
  });
  let next: SessionFacts = { ...f, pendingPermissions };
  if (e.toolUseId) {
    const openTools = new Map(f.openTools);
    openTools.delete(e.toolUseId);
    next = { ...next, openTools, tombstones: addTombstone(f.tombstones, e.toolUseId) };
  }
  if (!e.tool) return next;
  const ref = toolRef(e);
  if (e.agentId) return touchSubagent(next, e, ref);
  return { ...next, lastTool: ref };
}

function addTombstone(list: readonly string[], id: string): readonly string[] {
  if (list.includes(id)) return list;
  const next = [...list, id];
  return next.length > MAX_TOMBSTONES ? next.slice(next.length - MAX_TOMBSTONES) : next;
}

function touchSubagent(f: SessionFacts, e: SanitizedEvent, ref: ToolRef): SessionFacts {
  if (!e.agentId) return f;
  return upsertSubagent(f, e.agentId, e.at, (s) => ({
    ...s,
    type: s.type || e.agentType || '',
    lastTool: ref,
  }));
}

function upsertSubagent(
  f: SessionFacts,
  agentId: string,
  at: number,
  update: (s: Subagent) => Subagent,
): SessionFacts {
  const current = f.subagents.get(agentId);
  if (!current && f.subagents.size >= MAX_SUBAGENTS) return f;
  const base: Subagent = current ?? {
    id: agentId,
    type: '',
    status: 'running',
    lastTool: null,
    startedAt: at,
    finishedAt: null,
  };
  const subagents = new Map(f.subagents);
  subagents.set(agentId, update(base));
  return { ...f, subagents };
}

/** needs_input에 처음 들어간 시각을 유지한다. 대기가 없어지면 지운다. */
export function withNeedsInputSince(f: SessionFacts, at: number): SessionFacts {
  const pending = hasPendingInput(f);
  if (pending && f.needsInputSince === null) {
    const since = Math.min(
      at,
      ...f.pendingPermissions.map((p) => p.since),
      f.pendingElicitationSince ?? at,
    );
    return { ...f, needsInputSince: since };
  }
  if (!pending && f.needsInputSince !== null) return { ...f, needsInputSince: null };
  return f;
}
