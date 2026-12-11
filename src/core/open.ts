// 책상을 눌렀을 때 그 세션을 어떻게 열지 정한다(순수 함수).
// 근거: .dev-flow/research/05-open-session.md "PIX-30 범위 제안"
//  - 실행 중인 세션을 새 창에서 resume하지 않는다(같은 세션을 두 프로세스가 잡는 위험).
import type { OpenPlan } from '../shared/view.js';
import { ENTRYPOINT_DESKTOP, ENTRYPOINT_PRINT } from '../shared/origin.js';
import type { SessionFacts } from './facts.js';

export function openPlan(f: SessionFacts, ended: boolean): OpenPlan {
  if (ended) {
    if (!f.prompted) return { action: 'none', reason: 'no_conversation' };
    if (!f.cwd) return { action: 'none', reason: 'no_folder' };
    return { action: 'resume', reason: null };
  }
  if (f.entrypoint === ENTRYPOINT_DESKTOP) return { action: 'desktop', reason: null };
  if (f.entrypoint === ENTRYPOINT_PRINT) return { action: 'none', reason: 'no_window' };
  if (f.pid === null) return { action: 'none', reason: 'no_process' };
  return { action: 'focus', reason: null };
}
