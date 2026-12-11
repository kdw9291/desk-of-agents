import { describe, expect, it, vi } from 'vitest';
import {
  appFocusScript,
  focusScript,
  macResumeCommand,
  Opener,
  systemRoot,
  windowsCommand,
  type OpenRequest,
  type RunCommand,
  type RunResult,
} from '../../src/server/opener.js';

const ID = '6c611114-f4ad-49fd-ace8-ad3a8dfc4c9b';
const DANGEROUS_DIR = 'C:\\work\\a & b ^ (c) %PATH% "q"';

function request(overrides: Partial<OpenRequest> = {}): OpenRequest {
  return { action: 'resume', sessionId: ID, pid: 4321, cwd: 'C:\\work', ...overrides };
}

function opener(result: RunResult = 0, platform: NodeJS.Platform = 'win32') {
  const run = vi.fn<RunCommand>(() => Promise.resolve(result));
  const target = new Opener({
    platform,
    run,
    env: { SystemRoot: 'C:\\Windows' },
    isFolder: () => true,
  });
  return { target, run };
}

describe('windowsCommand', () => {
  it('OS 프로그램은 절대 경로로 부른다', () => {
    // then
    expect(windowsCommand(request({ action: 'focus' }), 'C:\\Windows').file).toBe(
      'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    );
    expect(windowsCommand(request(), 'C:\\Windows').file).toBe('C:\\Windows\\System32\\cmd.exe');
  });

  it('이어 열기: 위험 문자가 든 폴더는 명령 문자열이 아니라 cwd 옵션으로만 넘긴다', () => {
    // when
    const command = windowsCommand(request({ cwd: DANGEROUS_DIR }), 'C:\\Windows');
    // then
    expect(command.args).toEqual([`/d /c start "" claude --resume ${ID}`]);
    expect(command.cwd).toBe(DANGEROUS_DIR);
    expect(command.verbatim).toBe(true);
    expect(command.args.join(' ')).not.toContain('work');
  });

  it('데스크톱 앱 세션은 세션 pid에서 앱 창을 찾는 고정 스크립트로 연다', () => {
    // when
    const command = windowsCommand(request({ action: 'desktop', pid: 28068 }), 'C:\\Windows');
    const encoded = command.args[command.args.indexOf('-EncodedCommand') + 1] ?? '';
    // then
    expect(command.file).toBe('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
    expect(Buffer.from(encoded, 'base64').toString('utf16le')).toBe(appFocusScript(28068));
    expect(appFocusScript(28068)).toContain('$current = 28068');
  });

  it('UUID가 아닌 세션 id로는 명령을 만들지 않는다', () => {
    // then
    expect(() => windowsCommand(request({ sessionId: `${ID} & calc` }), 'C:\\Windows')).toThrow();
  });

  it('창 이동 스크립트는 고정 문자열에 정수 pid만 넣어 인코딩한다', () => {
    // when
    const command = windowsCommand(request({ action: 'focus', pid: 4321 }), 'C:\\Windows');
    const encoded = command.args[command.args.indexOf('-EncodedCommand') + 1] ?? '';
    const script = Buffer.from(encoded, 'base64').toString('utf16le');
    // then
    expect(script).toBe(focusScript(4321));
    expect(script).toContain('Get-Process -Id 4321');
    expect(script).toContain('AttachConsole(4321)');
    expect(command.args).toContain('-NoProfile');
  });

  it('pid가 정수가 아니면 스크립트를 만들지 않는다', () => {
    // then
    expect(() => focusScript(1.5)).toThrow();
    expect(() => focusScript(-3)).toThrow();
    expect(() => appFocusScript(0)).toThrow();
  });
});

describe('systemRoot', () => {
  it('환경 변수가 이상하면 기본 경로를 쓴다', () => {
    // then
    expect(systemRoot({ SystemRoot: 'D:\\Win' })).toBe('D:\\Win');
    expect(systemRoot({ SystemRoot: 'C:\\Windows" & calc' })).toBe('C:\\Windows');
    expect(systemRoot({ SystemRoot: '\\\\evil\\share' })).toBe('C:\\Windows');
    expect(systemRoot({})).toBe('C:\\Windows');
  });
});

describe('macResumeCommand', () => {
  it('폴더와 id를 AppleScript 소스가 아닌 인자로 넘기고 quoted form of로 인용한다', () => {
    // when
    const command = macResumeCommand(
      request({ cwd: '/Users/a/test dir \'q"; do shell script "x' }),
    );
    // then
    expect(command.file).toBe('/usr/bin/osascript');
    expect(command.args[1]).toContain('quoted form of dirPath');
    expect(command.args[1]).not.toContain('Users');
    expect(command.args.slice(2)).toEqual(['/Users/a/test dir \'q"; do shell script "x', ID]);
  });
});

describe('Opener', () => {
  it('Windows가 아니면 아무것도 실행하지 않는다', async () => {
    // given
    const { target, run } = opener(0, 'darwin');
    // then
    await expect(target.open(request())).resolves.toEqual({ ok: false, reason: 'unsupported_os' });
    expect(run).not.toHaveBeenCalled();
  });

  it('없는 폴더나 상대 경로면 이어 열지 않는다', async () => {
    // given
    const run = vi.fn(() => Promise.resolve<RunResult>(0));
    const target = new Opener({ platform: 'win32', run, isFolder: () => false });
    // then
    await expect(target.open(request())).resolves.toEqual({ ok: false, reason: 'folder_missing' });
    await expect(target.open(request({ cwd: 'work' }))).resolves.toEqual({
      ok: false,
      reason: 'folder_missing',
    });
    expect(run).not.toHaveBeenCalled();
  });

  it('UUID가 아닌 세션은 실행하지 않는다', async () => {
    // given
    const { target, run } = opener();
    // then
    await expect(target.open(request({ sessionId: 'abc' }))).resolves.toEqual({
      ok: false,
      reason: 'invalid_session',
    });
    expect(run).not.toHaveBeenCalled();
  });

  it.each<[RunResult, string]>([
    [3, 'window_not_found'],
    [4, 'not_in_front'],
    [5, 'window_not_found'],
    [1, 'launch_failed'],
    ['timeout', 'timeout'],
    ['error', 'launch_failed'],
  ])('창 이동 결과 %s → %s', async (result, reason) => {
    // given
    const { target } = opener(result);
    // then
    await expect(target.open(request({ action: 'focus' }))).resolves.toEqual({ ok: false, reason });
  });

  it('성공하면 ok', async () => {
    // given
    const { target, run } = opener(0);
    // then
    await expect(target.open(request())).resolves.toEqual({ ok: true });
    expect(run).toHaveBeenCalledTimes(1);
  });
});
