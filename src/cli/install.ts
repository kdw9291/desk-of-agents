// install/uninstall의 settings.json 병합 규칙(순수 함수, 테스트 대상).
// 파일 읽기·쓰기·백업은 install-files.ts가 맡는다. Java로 치면 도메인 로직과 Repository를 나눈 것이다.
//
// Claude Code settings.json의 hooks 형식: { hooks: { <이벤트>: [ { matcher?, hooks: [ {type, command, async} ] } ] } }
// 우리 항목은 collector 경로(…/.desk-of-agents/collector.mjs 또는 설치 때 쓴 경로)로 알아본다.

/** 등록할 hook 이벤트. mvp-lab에서 collector로 수집을 확인한 목록(.dev-flow/research/03-mvp-measurements.md) */
export const HOOK_EVENTS = [
  'SessionStart',
  'SessionEnd',
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'PostToolUseFailure',
  'PermissionRequest',
  'PermissionDenied',
  'Notification',
  'Stop',
  'StopFailure',
  'SubagentStart',
  'SubagentStop',
  'PreCompact',
  'PostCompact',
] as const;

export type HookEvent = (typeof HOOK_EVENTS)[number];

/** 우리 collector를 알아보는 경로 끝부분 */
const COLLECTOR_MARKER = '.desk-of-agents/collector.mjs';

/** settings.json 형식이 예상과 달라 건드리지 않고 멈춰야 할 때 */
export class SettingsError extends Error {
  override readonly name = 'SettingsError';
}

export interface MergeResult {
  settings: unknown;
  /** 바뀐 이벤트 이름(HOOK_EVENTS 순서) */
  changed: string[];
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * hook에 넣을 명령. 경로는 슬래시로 통일하고 큰따옴표로 감싼다(공백 경로 대비).
 * 경로에 따옴표·줄바꿈이 있으면 명령이 깨지거나 다른 명령이 끼어들 수 있으므로 거부한다.
 */
export function collectorCommand(collectorPath: string): string {
  if (/["\r\n`$]/.test(collectorPath)) {
    throw new SettingsError(`collector 경로에 쓸 수 없는 문자가 있습니다: ${collectorPath}`);
  }
  return `node "${collectorPath.replaceAll('\\', '/')}"`;
}

export function isOurHook(hook: unknown): boolean {
  if (!isObject(hook) || hook['type'] !== 'command' || typeof hook['command'] !== 'string') {
    return false;
  }
  return hook['command'].replaceAll('\\', '/').includes(COLLECTOR_MARKER);
}

function hooksOf(settings: Json): Json {
  const hooks = settings['hooks'];
  if (hooks === undefined) return {};
  if (!isObject(hooks)) throw new SettingsError('settings.json의 "hooks"가 객체가 아닙니다.');
  return hooks;
}

function rootOf(settings: unknown): Json {
  if (settings === undefined) return {};
  if (!isObject(settings)) throw new SettingsError('settings.json 최상위가 객체가 아닙니다.');
  return settings;
}

const eventOrder = (name: string): number => {
  const index = (HOOK_EVENTS as readonly string[]).indexOf(name);
  return index === -1 ? HOOK_EVENTS.length : index;
};

/** 우리 hook을 이벤트마다 하나씩 둔다. 이미 있으면 명령만 맞추고, 없으면 그룹을 덧붙인다 */
export function addHooks(settings: unknown, command: string): MergeResult {
  const root = rootOf(settings);
  const hooks = { ...hooksOf(root) };
  const changed: string[] = [];

  for (const event of HOOK_EVENTS) {
    const groups = hooks[event] ?? [];
    if (!Array.isArray(groups)) {
      throw new SettingsError(`settings.json의 hooks.${event}가 배열이 아닙니다.`);
    }
    let found = false;
    let updated = false;
    const next = groups.map((group: unknown) => {
      if (!isObject(group) || !Array.isArray(group['hooks'])) return group;
      const inner = (group['hooks'] as unknown[]).map((hook) => {
        if (!isOurHook(hook)) return hook;
        found = true;
        if ((hook as Json)['command'] === command) return hook;
        updated = true;
        return { ...(hook as Json), command, async: true };
      });
      return { ...group, hooks: inner };
    });
    if (!found) {
      next.push({ hooks: [{ type: 'command', command, async: true }] });
      updated = true;
    }
    if (updated) {
      hooks[event] = next;
      changed.push(event);
    }
  }
  if (changed.length === 0) return { settings, changed };
  return { settings: { ...root, hooks }, changed };
}

/** 우리 hook만 지운다. 우리 것을 지워 비게 된 그룹·이벤트·hooks만 정리한다 */
export function removeHooks(settings: unknown): MergeResult {
  if (settings === undefined) return { settings, changed: [] };
  const root = rootOf(settings);
  const original = root['hooks'];
  if (!isObject(original)) return { settings, changed: [] };
  const hooks: Json = {};
  const changed: string[] = [];

  for (const [event, groups] of Object.entries(original)) {
    if (!Array.isArray(groups)) {
      hooks[event] = groups; // 모르는 형식은 그대로 둔다
      continue;
    }
    let removed = false;
    const next: unknown[] = [];
    for (const group of groups) {
      if (!isObject(group) || !Array.isArray(group['hooks'])) {
        next.push(group);
        continue;
      }
      const inner = (group['hooks'] as unknown[]).filter((hook) => !isOurHook(hook));
      if (inner.length === (group['hooks'] as unknown[]).length) {
        next.push(group);
        continue;
      }
      removed = true;
      if (inner.length > 0) next.push({ ...group, hooks: inner });
    }
    if (removed) changed.push(event);
    if (!removed || next.length > 0) hooks[event] = removed ? next : groups;
  }
  if (changed.length === 0) return { settings, changed };
  changed.sort((a, b) => eventOrder(a) - eventOrder(b));
  const rest = Object.fromEntries(Object.entries(root).filter(([key]) => key !== 'hooks'));
  return {
    settings: Object.keys(hooks).length > 0 ? { ...rest, hooks } : rest,
    changed,
  };
}
