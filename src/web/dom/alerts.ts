// 상태가 바뀌었다고 알리기: 입력 필요 브라우저 알림·소리(설정으로 켬)와 화면 낭독기 안내.
import type { SessionView } from '../../shared/view.js';
import { t } from '../i18n.js';
import { needsInputArrivals, notifyPlan } from '../notify.js';
import { newAlerts } from '../tooltip.js';
import { Notifier } from './notifier.js';
import { byId, readStored, writeStored } from './page-kit.js';

const NOTIFY_KEY = 'desk-of-agents.notify';

export interface Alerts {
  /** 새 화면 데이터가 왔을 때: 바뀐 것을 알린다 */
  onView(previous: SessionView[] | null, next: SessionView[]): void;
  /** 알림 권한 안내를 지금 언어·상태로 다시 쓴다 */
  showHint(): void;
}

export function setupAlerts(onNotificationClick: (sessionId: string) => void): Alerts {
  const notifier = new Notifier(onNotificationClick);
  const box = byId('notify') as HTMLInputElement;
  let enabled = readStored(NOTIFY_KEY) === 'on';

  function showHint(): void {
    const hint = byId('notify-hint');
    const blocked = enabled && notifier.permission() !== 'granted';
    hint.hidden = !blocked;
    hint.textContent = blocked ? t().page.notifyBlocked : '';
  }

  box.checked = enabled;
  box.addEventListener('change', () => {
    enabled = box.checked;
    writeStored(NOTIFY_KEY, enabled ? 'on' : 'off');
    if (enabled) void notifier.enable().then(showHint);
    else showHint();
  });
  // 소리는 사용자 동작 뒤에만 낼 수 있어서, 다시 열었을 때는 첫 클릭·키 입력 때 준비한다.
  const unlock = (): void => {
    if (enabled) notifier.unlockSound();
  };
  document.addEventListener('pointerdown', unlock);
  document.addEventListener('keydown', unlock);
  showHint();

  return {
    onView(previous, next) {
      const spoken = newAlerts(previous, next);
      if (spoken.length > 0) byId('announcer').textContent = spoken.join('. ');
      notifier.run(
        notifyPlan(needsInputArrivals(previous, next), {
          enabled,
          permission: notifier.permission(),
          hidden: document.hidden,
        }),
      );
    },
    showHint,
  };
}
