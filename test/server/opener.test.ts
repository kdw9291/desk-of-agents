import { describe, expect, it, vi } from 'vitest';
import {
  focusScript,
  macCommands,
  MAC_APP_FOCUS,
  MAC_ITERM_FOCUS,
  MAC_TERMINAL_FOCUS,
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

  it('데스크톱 앱 세션도 같은 창 찾기 스크립트로 연다(콘솔이 없으면 조상의 앱 창)', () => {
    // when
    const command = windowsCommand(request({ action: 'desktop', pid: 28068 }), 'C:\\Windows');
    const encoded = command.args[command.args.indexOf('-EncodedCommand') + 1] ?? '';
    // then
    expect(command.file).toBe('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
    expect(Buffer.from(encoded, 'base64').toString('utf16le')).toBe(focusScript(28068));
    expect(focusScript(28068)).toContain('$current = 28068');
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
    expect(() => focusScript(0)).toThrow();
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

describe('macCommands', () => {
  const MAC_DIR = '/Users/a/test dir \'q"; do shell script "x';

  it('이어 열기: 폴더와 id를 AppleScript 소스가 아닌 인자로 넘기고 quoted form of로 인용한다', () => {
    // when
    const [command] = macCommands(request({ cwd: MAC_DIR }), false);
    // then
    expect(command?.file).toBe('/usr/bin/osascript');
    expect(command?.args[1]).toContain('quoted form of dirPath');
    expect(command?.args[1]).not.toContain('Users');
    expect(command?.args.slice(2)).toEqual([MAC_DIR, ID]);
  });

  it('창 이동: Terminal → iTerm2 → 조상이 Claude 앱이면 앱 순서로, pid만 인자로 넘긴다', () => {
    // when
    const commands = macCommands(request({ action: 'focus', pid: 4321 }), true);
    // then
    expect(commands.map((c) => c.args)).toEqual([
      ['-e', MAC_TERMINAL_FOCUS, '4321'],
      ['-e', MAC_ITERM_FOCUS, '4321'],
      ['-e', MAC_APP_FOCUS, '4321'],
    ]);
    expect(commands.every((c) => c.file === '/usr/bin/osascript')).toBe(true);
  });

  it('iTerm2가 없으면 iTerm2 스크립트를 부르지 않는다(앱 찾기 창 방지)', () => {
    // then
    expect(macCommands(request({ action: 'focus' }), false).map((c) => c.args[1])).toEqual([
      MAC_TERMINAL_FOCUS,
      MAC_APP_FOCUS,
    ]);
  });

  it('앱 대체 스크립트는 조상에 Claude.app·Warp.app·cmux.app이 있을 때만 그 앱을 앞으로 가져온다', () => {
    // then
    expect(MAC_APP_FOCUS).toContain('/bin/ps -o ppid= -p');
    expect(MAC_APP_FOCUS).toContain('contains "/Claude.app/"');
    expect(MAC_APP_FOCUS).toContain('contains "/Warp.app/"');
    expect(MAC_APP_FOCUS).toContain('tell application "Warp" to activate');
    expect(MAC_APP_FOCUS).toContain('contains "/cmux.app/"');
    expect(MAC_APP_FOCUS).toContain('tell application "cmux" to activate');
    // 앱 이름은 고정 문자열뿐이고 외부 값은 정수 pid 하나다
    expect(MAC_APP_FOCUS.match(/item \d of argv/g)).toEqual(['item 1 of argv']);
    expect(MAC_APP_FOCUS).toContain('repeat 6 times');
    expect(MAC_APP_FOCUS).toContain('(item 1 of argv) as integer');
  });

  it('창 이동 스크립트는 pid를 정수로 바꾸고 claude·node 프로세스만 다룬다', () => {
    // then
    for (const script of [MAC_TERMINAL_FOCUS, MAC_ITERM_FOCUS]) {
      expect(script).toContain('(item 1 of argv) as integer');
      expect(script).toContain('/bin/ps -o comm= -p');
      expect(script).toContain('does not contain "claude"');
      expect(script).toContain('tty of');
    }
  });

  it('데스크톱 앱 세션도 터미널 탭을 먼저 찾고, 없으면 앱을 앞으로(절대 경로 open)', () => {
    // when
    const commands = macCommands(request({ action: 'desktop' }), false);
    // then
    expect(commands.map((c) => c.args[1])).toEqual([MAC_TERMINAL_FOCUS, 'Claude']);
    expect(commands[1]).toEqual({
      file: '/usr/bin/open',
      args: ['-a', 'Claude'],
      timeoutMs: expect.any(Number) as number,
    });
  });

  it('UUID가 아닌 id·정수가 아닌 pid로는 명령을 만들지 않는다', () => {
    // then
    expect(() => macCommands(request({ sessionId: `${ID}' ; rm` }), false)).toThrow();
    expect(() => macCommands(request({ action: 'focus', pid: 1.5 }), false)).toThrow();
  });
});

describe('Opener', () => {
  it('Windows·macOS가 아니면 아무것도 실행하지 않는다', async () => {
    // given
    const { target, run } = opener(0, 'linux');
    // then
    await expect(target.open(request())).resolves.toEqual({ ok: false, reason: 'unsupported_os' });
    expect(run).not.toHaveBeenCalled();
  });

  it('macOS: Terminal·iTerm2·Claude 앱 모두에서 못 찾으면 window_not_found', async () => {
    // given
    const run = vi.fn<RunCommand>(() => Promise.resolve(1));
    const target = new Opener({
      platform: 'darwin',
      run,
      isFolder: () => true,
      hasIterm: () => true,
    });
    // then
    await expect(target.open(request({ action: 'focus' }))).resolves.toEqual({
      ok: false,
      reason: 'window_not_found',
    });
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('macOS: iTerm2에서 찾으면 ok', async () => {
    // given
    const run = vi.fn<RunCommand>().mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    const target = new Opener({
      platform: 'darwin',
      run,
      isFolder: () => true,
      hasIterm: () => true,
    });
    // then
    await expect(target.open(request({ action: 'focus' }))).resolves.toEqual({ ok: true });
  });

  it('macOS: 이어 열기는 POSIX 절대 경로만', async () => {
    // given
    const run = vi.fn<RunCommand>(() => Promise.resolve(0));
    const target = new Opener({
      platform: 'darwin',
      run,
      isFolder: () => true,
      hasIterm: () => false,
    });
    // then
    await expect(target.open(request({ cwd: '/Users/a/work' }))).resolves.toEqual({ ok: true });
    await expect(target.open(request({ cwd: 'C:\\work' }))).resolves.toEqual({
      ok: false,
      reason: 'folder_missing',
    });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('macOS: 시간 초과(자동화 권한 창 무응답)면 다음 터미널을 시도하지 않는다', async () => {
    // given
    const run = vi.fn<RunCommand>(() => Promise.resolve('timeout'));
    const target = new Opener({
      platform: 'darwin',
      run,
      isFolder: () => true,
      hasIterm: () => true,
    });
    // then
    await expect(target.open(request({ action: 'focus' }))).resolves.toEqual({
      ok: false,
      reason: 'timeout',
    });
    expect(run).toHaveBeenCalledTimes(1);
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
