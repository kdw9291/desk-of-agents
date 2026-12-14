// 책상 클릭 → 서버에 세션 창 열기 요청. 실패하면 화면 아래에 잠깐 이유를 보여 준다.
// 화면은 세션 id만 보낸다. 어떻게 열지는 서버가 자기 상태로 정한다.
import { OPEN_PATH, PAGE_TOKEN_HEADER, PAGE_TOKEN_PATH } from '../../shared/config.js';
import type { OpenPlan } from '../../shared/view.js';
import { t, type Messages } from '../i18n.js';
import { byId } from './page-kit.js';

type FailReason = keyof Messages['open']['failed'];

const NOTICE_MS = 4000;

/** 열 대상: 세션 목록의 SessionView, 또는 이력의 종료 세션 */
export interface OpenTarget {
  id: string;
  name: string;
  open: OpenPlan;
}

export interface SessionOpener {
  open(session: OpenTarget): Promise<void>;
}

export function setupOpener(): SessionOpener {
  const notice = byId('open-notice');
  let token: string | null = null;
  let hideTimer: number | undefined;

  function show(text: string): void {
    notice.textContent = text;
    notice.hidden = false;
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      notice.hidden = true;
    }, NOTICE_MS);
  }

  function failText(reason: unknown): string {
    const failed = t().open.failed;
    return typeof reason === 'string' && Object.hasOwn(failed, reason)
      ? failed[reason as FailReason]
      : failed.launch_failed;
  }

  async function pageToken(refresh: boolean): Promise<string> {
    if (token && !refresh) return token;
    const res = await fetch(PAGE_TOKEN_PATH, { cache: 'no-store' });
    const body = (await res.json()) as { token?: unknown };
    token = typeof body.token === 'string' ? body.token : '';
    return token;
  }

  async function post(id: string, refresh: boolean): Promise<Response> {
    return fetch(OPEN_PATH, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [PAGE_TOKEN_HEADER]: await pageToken(refresh),
      },
      body: JSON.stringify({ sessionId: id }),
    });
  }

  async function open(session: OpenTarget): Promise<void> {
    if (session.open.action === 'none') return; // 이유는 툴팁에 이미 보인다
    if (session.open.action === 'resume') show(t().open.opening(session.name));
    try {
      let res = await post(session.id, false);
      // 서버가 다시 켜지면 화면 토큰이 바뀐다
      if (res.status === 401) res = await post(session.id, true);
      const body = (await res.json().catch(() => ({}))) as { ok?: unknown; reason?: unknown };
      if (body.ok !== true) show(failText(body.reason));
    } catch {
      show(t().open.failed.network);
    }
  }

  return { open };
}
