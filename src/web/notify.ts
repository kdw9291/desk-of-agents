// 입력 필요 알림: 세션이 입력 필요로 새로 바뀌면 브라우저 알림과 짧은 소리로 알린다.
// 판단(무엇을 알릴지)은 여기 순수 함수로 두고, 브라우저 API 호출은 dom/notifier.ts가 맡는다.
import type { SessionView } from '../shared/view.js';
import { toolText } from './format.js';
import { t } from './i18n.js';

export type NotifyPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export interface NotificationDraft {
  /** 같은 세션 알림은 새 알림으로 바꿔 끼운다(쌓이지 않게) */
  tag: string;
  title: string;
  body: string;
}

export interface NotifyPlan {
  notifications: NotificationDraft[];
  sound: boolean;
}

/** 입력 필요로 새로 바뀐 세션. 처음 받은 화면은 이미 기다리던 것이라 알리지 않는다 */
export function needsInputArrivals(
  prev: readonly SessionView[] | null,
  next: readonly SessionView[],
): SessionView[] {
  if (prev === null) return [];
  const before = new Map(prev.map((s) => [s.id, s.status]));
  return next.filter((s) => s.status === 'needs_input' && before.get(s.id) !== 'needs_input');
}

/**
 * 알림 계획. 켜져 있을 때만 알린다.
 * 탭을 보고 있으면 소리만(화면에 이미 보임), 안 보고 있고 권한이 있으면 알림도 띄운다.
 */
export function notifyPlan(
  arrivals: readonly SessionView[],
  options: { enabled: boolean; permission: NotifyPermission; hidden: boolean },
): NotifyPlan {
  if (!options.enabled || arrivals.length === 0) return { notifications: [], sound: false };
  const notifications =
    options.hidden && options.permission === 'granted'
      ? arrivals.map((s) => ({
          tag: s.id,
          title: t().alert.needsInput(s.name),
          body: toolText(s.pending),
        }))
      : [];
  return { notifications, sound: true };
}
