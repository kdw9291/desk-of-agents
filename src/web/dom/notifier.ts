// 브라우저 알림·소리 실행기. 무엇을 알릴지는 ../notify.ts의 notifyPlan이 정한다.
import type { NotifyPermission, NotifyPlan } from '../notify.js';

/** 브라우저 쪽 실행기: 권한, 알림 띄우기, 소리 */
export class Notifier {
  private audio: AudioContext | null = null;

  constructor(private readonly onClick: (sessionId: string) => void) {}

  permission(): NotifyPermission {
    return 'Notification' in window ? Notification.permission : 'unsupported';
  }

  /** 사용자가 켤 때(클릭 안에서) 부른다: 권한 요청과 소리 준비 */
  async enable(): Promise<NotifyPermission> {
    this.unlockSound();
    if (this.permission() === 'default') await Notification.requestPermission();
    return this.permission();
  }

  /** 브라우저는 사용자 동작 뒤에만 소리를 허용한다. 첫 클릭·키 입력 때 준비해 둔다 */
  unlockSound(): void {
    try {
      this.audio ??= new AudioContext();
      if (this.audio.state === 'suspended') void this.audio.resume();
    } catch {
      this.audio = null;
    }
  }

  run(plan: NotifyPlan): void {
    for (const draft of plan.notifications) {
      try {
        const n = new Notification(draft.title, { body: draft.body, tag: draft.tag });
        n.addEventListener('click', () => {
          window.focus();
          this.onClick(draft.tag);
          n.close();
        });
      } catch {
        // 알림을 띄울 수 없는 환경이면 소리만 남는다.
      }
    }
    if (plan.sound) this.beep();
  }

  /** 두 번 짧게 울리는 소리(파일 없이 만든다) */
  private beep(): void {
    const ctx = this.audio;
    if (!ctx || ctx.state !== 'running') return;
    for (const [offset, freq] of [
      [0, 880],
      [0.18, 1175],
    ] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + offset;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.15, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.15);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.16);
    }
  }
}
