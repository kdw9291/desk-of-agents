// core: 도메인. 상태 머신 reducer, 메시지 연결, 뷰 모델 선택자.
// IO를 하지 않는다(node:* 금지). 시각은 인자로 받는다.
export * from './constants.js';
export { derive } from './derive.js';
export { displayName, type SessionFacts } from './facts.js';
export type { MessageRecord } from './messages.js';
export type { AgentObservation } from './reconcile.js';
export { emptyState, reduce, type Input, type OfficeState } from './reduce.js';
export { openPlan } from './open.js';
export { selectView } from './select.js';
