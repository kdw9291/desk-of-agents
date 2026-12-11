import { describe, expect, it } from 'vitest';
import {
  addHooks,
  collectorCommand,
  HOOK_EVENTS,
  isOurHook,
  removeHooks,
  SettingsError,
} from '../../src/cli/install.js';

const COLLECTOR = 'C:\\Users\\me\\.desk-of-agents\\collector.mjs';
const COMMAND = collectorCommand(COLLECTOR);

function ours(command = COMMAND): { type: string; command: string; async: boolean } {
  return { type: 'command', command, async: true };
}

describe('collectorCommand', () => {
  it('경로를 슬래시로 바꾸고 따옴표로 감싼다', () => {
    // then
    expect(COMMAND).toBe('node "C:/Users/me/.desk-of-agents/collector.mjs"');
  });

  it('따옴표·줄바꿈이 든 경로는 거부한다(명령 주입 방지)', () => {
    // then
    expect(() => collectorCommand('C:\\a"b\\collector.mjs')).toThrow();
    expect(() => collectorCommand('/a\nb/collector.mjs')).toThrow();
  });
});

describe('isOurHook', () => {
  it.each<[unknown, boolean]>([
    [ours(), true],
    [ours('node "/home/x/.desk-of-agents/collector.mjs"'), true],
    [ours('node /home/x/.desk-of-agents/collector.mjs'), true],
    [{ type: 'command', command: 'node other.mjs' }, false],
    [{ type: 'http', url: 'http://x/.desk-of-agents/collector.mjs' }, false],
    [null, false],
  ])('%o → %s', (hook, expected) => {
    // then
    expect(isOurHook(hook)).toBe(expected);
  });
});

describe('addHooks', () => {
  it('설정이 없으면 hook 15종을 async command로 만든다', () => {
    // when
    const result = addHooks(undefined, COMMAND);
    // then
    expect(HOOK_EVENTS).toHaveLength(15);
    expect(result.changed).toEqual([...HOOK_EVENTS]);
    expect(result.settings).toEqual({
      hooks: Object.fromEntries(HOOK_EVENTS.map((e) => [e, [{ hooks: [ours()] }]])),
    });
  });

  it('다른 설정과 다른 hook은 그대로 두고 뒤에 덧붙인다', () => {
    // given
    const before = {
      model: 'opus',
      hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] },
    };
    // when
    const result = addHooks(before, COMMAND);
    // then
    const settings = result.settings as { model: string; hooks: Record<string, unknown[]> };
    expect(settings.model).toBe('opus');
    expect(settings.hooks['Stop']).toEqual([
      { hooks: [{ type: 'command', command: 'say done' }] },
      { hooks: [ours()] },
    ]);
    expect(before.hooks.Stop).toHaveLength(1); // 원본을 바꾸지 않는다
  });

  it('다시 실행해도 중복 등록하지 않는다', () => {
    // given
    const once = addHooks({}, COMMAND).settings;
    // when
    const twice = addHooks(once, COMMAND);
    // then
    expect(twice.changed).toEqual([]);
    expect(twice.settings).toEqual(once);
  });

  it('collector 경로가 바뀌었으면 우리 항목의 명령만 새 경로로 고친다', () => {
    // given
    const old = addHooks({}, 'node "/old/.desk-of-agents/collector.mjs"').settings;
    // when
    const result = addHooks(old, COMMAND);
    // then
    expect(result.changed).toEqual([...HOOK_EVENTS]);
    expect(result.settings).toEqual(addHooks({}, COMMAND).settings);
  });

  it.each<[string, unknown]>([
    ['설정이 객체가 아님', []],
    ['hooks가 객체가 아님', { hooks: [] }],
    ['이벤트 값이 배열이 아님', { hooks: { Stop: {} } }],
  ])('%s → 건드리지 않고 SettingsError', (_name, settings) => {
    // then
    expect(() => addHooks(settings, COMMAND)).toThrow(SettingsError);
  });
});

describe('removeHooks', () => {
  it('우리 항목만 지우고, 비게 된 그룹·이벤트·hooks는 정리한다', () => {
    // given
    const installed = addHooks(
      {
        model: 'opus',
        hooks: {
          Stop: [
            {
              hooks: [
                { type: 'command', command: 'say done' },
                ours('node "/x/.desk-of-agents/collector.mjs"'),
              ],
            },
          ],
        },
      },
      COMMAND,
    ).settings;
    // when
    const result = removeHooks(installed);
    // then
    expect(result.changed).toEqual([...HOOK_EVENTS]);
    expect(result.settings).toEqual({
      model: 'opus',
      hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] },
    });
  });

  it('설치 후 제거하면 원래 설정으로 돌아온다', () => {
    // given
    const original = { permissions: { allow: ['Bash(ls)'] } };
    // when
    const result = removeHooks(addHooks(original, COMMAND).settings);
    // then
    expect(result.settings).toEqual(original);
  });

  it('우리 항목이 없으면 바꾸지 않는다', () => {
    // given
    const settings = { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'x' }] }] } };
    // when
    const result = removeHooks(settings);
    // then
    expect(result.changed).toEqual([]);
    expect(result.settings).toEqual(settings);
  });

  it('설정 파일이 없으면 바꿀 것이 없다', () => {
    // then
    expect(removeHooks(undefined)).toEqual({ settings: undefined, changed: [] });
  });
});
