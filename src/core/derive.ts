// 사실 → 상태. 위에서부터 처음 맞는 규칙이 이긴다.
// 근거: .dev-flow/design/02-state-machine.md §5
import type { SessionStatus } from '../shared/view.js';
import { DONE_HOLD_MS, STALE_AFTER_MS } from './constants.js';
import type { SessionFacts } from './facts.js';

export function hasPendingInput(facts: SessionFacts): boolean {
  return facts.pendingPermissions.length > 0 || facts.pendingElicitationSince !== null;
}

export function isBusy(facts: SessionFacts): boolean {
  return facts.turnOpen || facts.openTools.size > 0 || facts.backgroundRunning > 0;
}

export function derive(facts: SessionFacts, now: number): SessionStatus {
  // 1. 종료
  if (facts.ended) return 'ended';

  // 2. 확인할 수 없음: 복원 직후, 또는 진행 중이어야 할 세션이 오래 조용함
  if (facts.restored) return 'stale';
  const pending = hasPendingInput(facts);
  const busy = isBusy(facts);
  if (pending || busy) {
    const lastHeard = Math.max(facts.lastEventAt ?? 0, facts.confirmedAt ?? 0, facts.firstSeenAt);
    if (now - lastHeard > STALE_AFTER_MS) return 'stale';
  }

  // 3. 사용자 입력 필요(턴이 열려 있어도 ❗가 우선)
  if (pending) return 'needs_input';
  // 4. 작업 중(턴 진행 또는 백그라운드 작업)
  if (busy) return 'working';
  // 5. 마지막 턴이 API 오류로 끝남
  if (facts.failure) return 'failed';
  // 6. 중단됐거나, 턴이 끝난 지 오래됨, 또는 턴이 없었음
  if (facts.interrupted || facts.turnEndedAt === null) return 'idle';
  if (now - facts.turnEndedAt >= DONE_HOLD_MS) return 'idle';
  // 7. 방금 끝남
  return 'done';
}
