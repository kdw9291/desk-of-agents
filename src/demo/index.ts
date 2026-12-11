// demo: 데모 시나리오를 바퀴마다 반복 재생한다. 이벤트는 collector와 같은 sanitize를 거쳐
// 서버의 /events로 HTTP POST한다(실제 수집 경로를 그대로 타서 통합 확인도 된다).
// shared만 import한다(ESLint 경계).
import { createHash } from 'node:crypto';
import { request } from 'node:http';
import { EVENTS_PATH, LOOPBACK_HOST, TOKEN_HEADER } from '../shared/config.js';
import type { SanitizedEvent } from '../shared/event.js';
import { sanitize } from '../shared/sanitize.js';

const DEMO_PID = '4242';
import { demoScenario, ROUND_MS } from './scenario.js';

export { demoScenario, ROUND_MS } from './scenario.js';

const hash = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 16);

export type PostEvent = (event: SanitizedEvent) => void;

export interface DemoPlayer {
  stop(): void;
}

/** 시나리오를 0바퀴부터 끝없이 재생한다. stop()으로 멈춘다 */
export function playDemo(post: PostEvent, now: () => number = Date.now): DemoPlayer {
  const timers = new Set<NodeJS.Timeout>();
  let stopped = false;

  const schedule = (delay: number, fn: () => void): void => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (!stopped) fn();
    }, delay);
    timers.add(timer);
  };

  const playRound = (round: number): void => {
    for (const step of demoScenario(round)) {
      schedule(step.at, () => {
        // 가짜 pid·실행 위치: 책상 툴팁이 실제처럼 "창으로 이동"을 보여 주게(데모 서버는 창을 열지 않는다)
        const event = sanitize(step.hook, {
          now: now(),
          socket: step.socket,
          pid: DEMO_PID,
          entrypoint: 'cli',
          hash,
        });
        if (event) post(event);
      });
    }
    schedule(ROUND_MS, () => playRound(round + 1));
  };

  playRound(0);
  return {
    stop(): void {
      stopped = true;
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
    },
  };
}

/** 로컬 서버로 이벤트 하나를 보낸다(실패는 무시: 데모는 계속 돈다) */
export function httpPoster(port: number, token: string): PostEvent {
  return (event) => {
    const body = JSON.stringify(event);
    const req = request({
      host: LOOPBACK_HOST,
      port,
      path: EVENTS_PATH,
      method: 'POST',
      timeout: 1000,
      headers: {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(body),
        [TOKEN_HEADER]: token,
      },
    });
    req.on('response', (res) => res.resume());
    req.on('timeout', () => req.destroy());
    req.on('error', () => undefined);
    req.end(body);
  };
}
