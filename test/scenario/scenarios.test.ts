// 실측 시나리오(.dev-flow/design/02-state-machine.md §7 W1~W5)를 fixture로 재현해
// sanitize → reduce → derive/selectView 파이프라인 전체를 시간 순으로 검증한다.
// fixture는 실측 로그의 이벤트 순서·형식을 따라 새로 쓴 합성 데이터다(실제 프롬프트·경로 없음).
import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { selectView } from '../../src/core/index.js';
import { BASE_TIME, loadFixture, runFixture } from './fixture.js';

/** fixture에 일부러 넣은 원문 조각. 화면 데이터에 나오면 안 된다. */
const SECRETS = ['비밀', '긴 지시문', '긴 안내문', 'last_assistant', '/tmp/x.output', 'transcript'];

const dir = new URL('../fixtures/scenarios/', import.meta.url);
const files = readdirSync(dir)
  .filter((f) => f.endsWith('.jsonl'))
  .sort();

describe('실측 기반 시나리오', () => {
  it('fixture가 있다', () => {
    // then
    expect(files.length).toBeGreaterThanOrEqual(6);
  });

  it.each(files)('%s', (file) => {
    // given
    const lines = loadFixture(new URL(file, dir));
    // when, then: 각 expect 줄에서 확인
    const state = runFixture(lines);
    expect(lines.some((l) => 'expect' in l)).toBe(true);
    // then: 출처에서 버린 필드가 화면 데이터까지 새지 않는다
    const view = JSON.stringify(selectView(state, BASE_TIME));
    for (const secret of SECRETS) expect(view).not.toContain(secret);
  });
});
