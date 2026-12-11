// 세션 "사실(facts)" 모델. 상태(status)는 저장하지 않고 derive가 사실에서 계산한다.
// 근거: .dev-flow/design/02-state-machine.md §1·§4
import type { PromptInfo } from '../shared/prompt.js';

export interface ToolRef {
  name: string;
  target: string;
}

export interface ToolCall extends ToolRef {
  toolUseId: string;
  startedAt: number;
}

export interface PendingPermission extends ToolRef {
  /** tool_name + tool_input 해시. PermissionRequest에는 tool_use_id가 없다 */
  key: string;
  since: number;
  agentId: string | null;
}

export interface Subagent {
  id: string;
  type: string;
  status: 'running' | 'finished';
  lastTool: ToolRef | null;
  startedAt: number;
  finishedAt: number | null;
}

export interface SessionFacts {
  id: string;
  /** hook의 session_title */
  title: string | null;
  /** reconcile(claude agents --json)의 name */
  agentName: string | null;
  cwd: string | null;
  permissionMode: string | null;
  messagingAddress: string | null;
  /** 세션 프로세스 번호(hook의 CLAUDE_PID, 없으면 agents --json의 pid) */
  pid: number | null;
  /** 실행 위치(cli, claude-desktop, sdk-cli 등) */
  entrypoint: string | null;
  /** 대화가 한 번이라도 있었음(이어 열기 가능 여부). 입력이나 resume 시작으로 켜진다 */
  prompted: boolean;

  turnOpen: boolean;
  promptId: string | null;
  turnStartedAt: number | null;
  openTools: ReadonlyMap<string, ToolCall>;
  /** 이미 닫힌 도구 호출. 늦게 도착한 PreToolUse를 무시하는 데 쓴다 */
  tombstones: readonly string[];
  pendingPermissions: readonly PendingPermission[];
  pendingElicitationSince: number | null;
  backgroundRunning: number;
  turnEndedAt: number | null;
  interrupted: boolean;
  failure: { error: string } | null;
  ended: { reason: string; at: number } | null;

  firstSeenAt: number;
  lastEventAt: number | null;
  confirmedAt: number | null;
  /** 스냅샷에서 복원된 뒤 아직 확인되지 않음 */
  restored: boolean;
  /** reconcile 목록에서 본 적 있음("사라짐" 판정에 필요) */
  seenByReconciler: boolean;

  lastPrompt: PromptInfo | null;
  lastTool: ToolRef | null;
  needsInputSince: number | null;
  subagents: ReadonlyMap<string, Subagent>;
}

export function newSession(id: string, now: number): SessionFacts {
  return {
    id,
    title: null,
    agentName: null,
    cwd: null,
    permissionMode: null,
    messagingAddress: null,
    pid: null,
    entrypoint: null,
    prompted: false,
    turnOpen: false,
    promptId: null,
    turnStartedAt: null,
    openTools: new Map(),
    tombstones: [],
    pendingPermissions: [],
    pendingElicitationSince: null,
    backgroundRunning: 0,
    turnEndedAt: null,
    interrupted: false,
    failure: null,
    ended: null,
    firstSeenAt: now,
    lastEventAt: null,
    confirmedAt: null,
    restored: false,
    seenByReconciler: false,
    lastPrompt: null,
    lastTool: null,
    needsInputSince: null,
    subagents: new Map(),
  };
}

/** 사용자에게 보여 줄 이름: 세션 제목 → agents 이름 → 작업 폴더 이름 → id 앞 8자 */
export function displayName(facts: SessionFacts): string {
  if (facts.title) return facts.title;
  if (facts.agentName) return facts.agentName;
  const folder = facts.cwd?.split(/[\\/]/).filter(Boolean).pop();
  return folder ?? facts.id.slice(0, 8);
}
