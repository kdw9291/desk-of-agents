// 정렬·숨기기: 사무실 책상과 세션 목록이 같은 규칙을 쓴다. DOM·스킨과 무관한 순수 함수.
// 저장은 브라우저(localStorage)에만 한다. 서버 상태는 바꾸지 않는다(설계 01 "정렬·숨기기는 localStorage").
import type { SessionStatus } from '../../shared/view.js';

export type SortMode = 'arrival' | 'name' | 'attention';
export const SORT_MODES: readonly SortMode[] = ['arrival', 'name', 'attention'];
export const SORT_KEY = 'desk-of-agents.sort';
export const HIDDEN_KEY = 'desk-of-agents.hidden';
/** 숨김 목록 상한(저장소가 끝없이 커지지 않게) */
export const MAX_HIDDEN = 200;

export interface Arrangement {
  sort: SortMode;
  hidden: ReadonlySet<string>;
}

export const DEFAULT_ARRANGEMENT: Arrangement = { sort: 'arrival', hidden: new Set() };

/** 주의 먼저: 사용자가 손댈 일이 있는 순서 */
const ATTENTION: readonly SessionStatus[] = [
  'needs_input',
  'failed',
  'done',
  'working',
  'idle',
  'stale',
  'ended',
];

interface Arrangeable {
  id: string;
  name: string;
  status: SessionStatus;
}

/** 숨긴 것을 빼고 정렬한다. 같은 순위는 들어온 순서(서버가 처음 본 순서)를 지킨다 */
export function arrange<T extends Arrangeable>(items: readonly T[], arrangement: Arrangement): T[] {
  const visible = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !arrangement.hidden.has(item.id));
  const compare = comparator(arrangement.sort);
  return visible.sort((a, b) => compare(a.item, b.item) || a.index - b.index).map((v) => v.item);
}

function comparator(sort: SortMode): (a: Arrangeable, b: Arrangeable) => number {
  switch (sort) {
    case 'arrival':
      return () => 0;
    case 'name':
      return (a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
    case 'attention':
      return (a, b) => ATTENTION.indexOf(a.status) - ATTENTION.indexOf(b.status);
  }
}

export function isSortMode(value: unknown): value is SortMode {
  return typeof value === 'string' && (SORT_MODES as readonly string[]).includes(value);
}

export function readSort(stored: string | null): SortMode {
  return isSortMode(stored) ? stored : 'arrival';
}

/** 저장된 숨김 목록. 깨졌거나 형식이 다르면 빈 목록 */
export function readHidden(stored: string | null): Set<string> {
  if (!stored) return new Set();
  try {
    const value: unknown = JSON.parse(stored);
    if (!Array.isArray(value)) return new Set();
    return new Set(
      value.filter((v): v is string => typeof v === 'string' && v.length <= 200).slice(-MAX_HIDDEN),
    );
  } catch {
    return new Set();
  }
}

/** 이제 없는 세션은 숨김 목록에서 지운다(세션 id는 다시 쓰이지 않는다) */
export function pruneHidden(hidden: ReadonlySet<string>, existing: Iterable<string>): Set<string> {
  const ids = new Set(existing);
  return new Set([...hidden].filter((id) => ids.has(id)));
}
