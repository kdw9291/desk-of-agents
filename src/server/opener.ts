// 책상 클릭으로 세션 창을 연다: 외부 프로그램을 실행하는 유일한 곳.
// 근거: .dev-flow/research/05-open-session.md, 위협 모델 04-data-privacy.md §5
//
// 안전 규칙
//  - OS 프로그램(cmd.exe, powershell.exe, osascript, open)은 절대 경로로 부른다. PATH의 같은 이름 프로그램을 막는다.
//  - 셸 문자열에 들어가는 외부 값은 정규식으로 검증한 세션 UUID와 정수 pid뿐이다.
//    작업 폴더는 명령 문자열이 아니라 spawn의 cwd 옵션으로만 넘긴다.
//  - 실제 실행은 주입받은 run이 한다(테스트에서는 아무것도 실행하지 않는다). 모든 실행에 타임아웃.
//  - macOS는 AppleScript(Terminal·iTerm2)로 한다. 실기기 확인 전(.dev-flow/research/05-mac-checklist.md).
//    폴더·id·pid는 AppleScript 소스가 아니라 argv로 넘긴다. Linux는 실행하지 않는다.
import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { posix, win32 } from 'node:path';

export type OpenTarget = 'focus' | 'desktop' | 'resume';

export interface OpenRequest {
  action: OpenTarget;
  sessionId: string;
  pid: number | null;
  cwd: string | null;
}

export type OpenFailure =
  | 'unsupported_os'
  | 'invalid_session'
  | 'folder_missing'
  | 'window_not_found'
  | 'not_in_front'
  | 'launch_failed'
  | 'timeout';

export type OpenResult = { ok: true } | { ok: false; reason: OpenFailure };

export interface Command {
  file: string;
  args: string[];
  cwd?: string;
  /** cmd.exe에 인자를 Node가 따옴표 처리하지 않고 그대로 넘긴다(start ""의 따옴표 때문) */
  verbatim?: boolean;
  timeoutMs: number;
}

/** 종료 코드. 시간 초과면 'timeout', 실행 자체 실패면 'error' */
export type RunResult = number | 'timeout' | 'error';
export type RunCommand = (command: Command) => Promise<RunResult>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SYSTEM_ROOT = /^[A-Za-z]:\\[A-Za-z0-9 ._\\-]*$/;
const LAUNCH_TIMEOUT_MS = 5000;
/** PowerShell은 C# 형식 컴파일(Add-Type)에 1~2초가 걸린다 */
const FOCUS_TIMEOUT_MS = 10_000;
/** macOS는 처음 쓸 때 "자동화 권한" 확인 창이 떠서 사용자가 누를 때까지 기다린다 */
const MAC_TIMEOUT_MS = 20_000;
const OSASCRIPT = '/usr/bin/osascript';
const MAC_OPEN = '/usr/bin/open';
export const ITERM_APP = '/Applications/iTerm.app';

/** focus 스크립트의 종료 코드 → 실패 이유 */
const FOCUS_EXIT: Readonly<Record<number, OpenFailure>> = {
  3: 'window_not_found',
  4: 'not_in_front',
  5: 'window_not_found',
};

export function isSessionUuid(value: string): boolean {
  return UUID.test(value);
}

export function systemRoot(env: NodeJS.ProcessEnv): string {
  const value = env['SystemRoot'] ?? env['SYSTEMROOT'];
  return value && SYSTEM_ROOT.test(value) ? value : 'C:\\Windows';
}

/**
 * 세션 창을 앞으로 가져오는 PowerShell 스크립트. pid만 정수로 들어가고 나머지는 고정 문자열이다.
 *  1. 터미널 세션: claude pid의 콘솔에 붙어 그 콘솔을 가진 창(Windows Terminal이면 WT 창)을 찾는다.
 *  2. 콘솔이 없으면(데스크톱 앱 세션): 부모를 따라 올라가며 이름이 claude이고 창을 가진 첫 프로세스(앱 창).
 *     실행 중인 세션에 `claude --desktop --resume`은 반응이 없어(실측) 앱 창만 앞으로 가져온다.
 * pid가 끝나 다른 프로그램에 재사용됐을 수 있어 프로세스 이름이 claude·node일 때만 다룬다.
 * 종료 코드: 0 성공, 3 창 없음, 4 앞으로 못 가져옴, 5 claude 프로세스 아님
 */
export function focusScript(pid: number): string {
  if (!Number.isInteger(pid) || pid <= 0) throw new Error('pid는 양의 정수여야 합니다.');
  return `$ErrorActionPreference = 'Stop'
$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue
if (-not $p -or @('claude', 'node') -notcontains $p.ProcessName) { exit 5 }
Add-Type -Namespace DeskOfAgents -Name Win -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern bool FreeConsole();
[DllImport("kernel32.dll")] public static extern bool AttachConsole(uint pid);
[DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
[DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint cmd);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
'@
$h = [IntPtr]::Zero
[void][DeskOfAgents.Win]::FreeConsole()
if ([DeskOfAgents.Win]::AttachConsole(${pid})) {
  $h = [DeskOfAgents.Win]::GetConsoleWindow()
  [void][DeskOfAgents.Win]::FreeConsole()
  if ($h -ne [IntPtr]::Zero) {
    $owner = [DeskOfAgents.Win]::GetWindow($h, 4)
    if ($owner -ne [IntPtr]::Zero) { $h = $owner }
  }
}
if ($h -eq [IntPtr]::Zero) {
  $current = ${pid}
  for ($i = 0; $i -lt 4 -and $current -gt 0; $i++) {
    $q = Get-Process -Id $current -ErrorAction SilentlyContinue
    if (-not $q -or $q.ProcessName -ne 'claude') { break }
    if ($q.MainWindowHandle -ne [IntPtr]::Zero) { $h = $q.MainWindowHandle; break }
    $current = [int](Get-CimInstance Win32_Process -Filter "ProcessId=$current").ParentProcessId
  }
}
if ($h -eq [IntPtr]::Zero) { exit 3 }
if ([DeskOfAgents.Win]::IsIconic($h)) { [void][DeskOfAgents.Win]::ShowWindow($h, 9) }
[void][DeskOfAgents.Win]::SetForegroundWindow($h)
if ([DeskOfAgents.Win]::GetForegroundWindow() -ne $h) {
  [DeskOfAgents.Win]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
  [DeskOfAgents.Win]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
  [void][DeskOfAgents.Win]::SetForegroundWindow($h)
}
if ([DeskOfAgents.Win]::GetForegroundWindow() -ne $h) { exit 4 }
exit 0
`;
}

/** PowerShell -EncodedCommand 값(UTF-16LE base64). 스크립트를 따옴표 처리 없이 넘긴다 */
export function encodePowerShell(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64');
}

export function windowsCommand(request: OpenRequest, root: string): Command {
  const system32 = win32.join(root, 'System32');
  const cmd = win32.join(system32, 'cmd.exe');
  if (request.action === 'focus' || request.action === 'desktop') {
    return {
      file: win32.join(system32, 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      args: [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-EncodedCommand',
        encodePowerShell(focusScript(request.pid ?? 0)),
      ],
      timeoutMs: FOCUS_TIMEOUT_MS,
    };
  }
  if (!isSessionUuid(request.sessionId)) throw new Error('세션 id가 UUID가 아닙니다.');
  // 새 콘솔 창은 start로 띄운다(기본 터미널이 Windows Terminal이면 WT 창). 폴더는 cwd 옵션으로만.
  return {
    file: cmd,
    args: [`/d /c start "" claude --resume ${request.sessionId}`],
    cwd: request.cwd ?? undefined,
    verbatim: true,
    timeoutMs: LAUNCH_TIMEOUT_MS,
  };
}

/**
 * AppleScript 공통 앞부분: argv의 pid(정수로 바꿈)가 claude·node 프로세스인지 보고 그 tty를 ttyPath에 둔다.
 * 쓰는 셸 명령은 고정 문자열 + 정수뿐이다. tty가 없으면(데스크톱 앱 세션 등) 오류로 끝낸다.
 */
const MAC_TTY_PRELUDE = [
  'set pidNum to (item 1 of argv) as integer',
  'set procName to do shell script "/bin/ps -o comm= -p " & pidNum',
  'if procName does not contain "claude" and procName does not contain "node" then error "not claude" number 5',
  'set ttyName to do shell script "/bin/ps -o tty= -p " & pidNum & " | /usr/bin/tr -d \' \'"',
  'if ttyName is "" or ttyName starts with "?" then error "no tty" number 3',
  'set ttyPath to "/dev/" & ttyName',
];

/** Terminal: 그 tty의 탭을 고르고 창을 맨 앞으로. 실행 중이 아니면 띄우지 않는다 */
export const MAC_TERMINAL_FOCUS = [
  'on run argv',
  ...MAC_TTY_PRELUDE,
  'if application "Terminal" is not running then error "not running" number 3',
  'tell application "Terminal"',
  'repeat with w in windows',
  'repeat with t in tabs of w',
  'if tty of t is ttyPath then',
  'set selected of t to true',
  'set index of w to 1',
  'activate',
  'return "found"',
  'end if',
  'end repeat',
  'end repeat',
  'end tell',
  'error "not found" number 3',
  'end run',
].join('\n');

/** iTerm2: 그 tty의 세션·탭·창을 고르고 앞으로. 설치돼 있을 때만 부른다(없는 앱을 가리키면 "앱 찾기" 창이 뜬다) */
export const MAC_ITERM_FOCUS = [
  'on run argv',
  ...MAC_TTY_PRELUDE,
  'if application "iTerm2" is not running then error "not running" number 3',
  'tell application "iTerm2"',
  'repeat with w in windows',
  'repeat with t in tabs of w',
  'repeat with s in sessions of t',
  'if tty of s is ttyPath then',
  'select w',
  'select t',
  'select s',
  'activate',
  'return "found"',
  'end if',
  'end repeat',
  'end repeat',
  'end repeat',
  'end tell',
  'error "not found" number 3',
  'end run',
].join('\n');

/**
 * 조상 앱 앞으로: pid의 조상(최대 6단계) 중 가장 가까운 Claude.app·Warp.app·cmux.app을 앞으로.
 * Windows의 "콘솔이 없으면 조상의 앱 창"과 같은 대체 경로. hook 없이 보정기로만 잡힌 데스크톱 세션,
 * 그리고 AppleScript로 탭을 고를 수 없는 터미널(Warp, cmux)용. 이 터미널들은 창까지만 앞으로 온다
 */
export const MAC_APP_FOCUS = [
  'on run argv',
  'set pidNum to (item 1 of argv) as integer',
  'set procName to do shell script "/bin/ps -o comm= -p " & pidNum',
  'if procName does not contain "claude" and procName does not contain "node" then error "not claude" number 5',
  'set current to pidNum',
  'repeat 6 times',
  'set parentText to do shell script "/bin/ps -o ppid= -p " & current & " | /usr/bin/tr -d \' \'"',
  'if parentText is "" then exit repeat',
  'set current to parentText as integer',
  'if current is less than 2 then exit repeat',
  'set parentName to do shell script "/bin/ps -o comm= -p " & current',
  'if parentName contains "/Claude.app/" then',
  'tell application "Claude" to activate',
  'return "found"',
  'else if parentName contains "/Warp.app/" then',
  'tell application "Warp" to activate',
  'return "found"',
  'else if parentName contains "/cmux.app/" then',
  'tell application "cmux" to activate',
  'return "found"',
  'end if',
  'end repeat',
  'error "not found" number 3',
  'end run',
].join('\n');

/** 새 Terminal 창에서 이어 열기. 폴더와 id는 argv로 받아 quoted form of로 셸 인용한다 */
export const MAC_TERMINAL_RESUME = [
  'on run argv',
  'set dirPath to item 1 of argv',
  'set sid to item 2 of argv',
  'tell application "Terminal"',
  'do script "cd " & quoted form of dirPath & " && claude --resume " & quoted form of sid',
  'activate',
  'end tell',
  'end run',
].join('\n');

function positivePid(pid: number | null): number {
  if (pid === null || !Number.isInteger(pid) || pid <= 0)
    throw new Error('pid는 양의 정수여야 합니다.');
  return pid;
}

/**
 * macOS 명령들. 앞의 것이 실패하면 다음 것을 시도한다(Windows의 창 찾기 순서와 같게).
 *  - 창 이동·데스크톱: Terminal 탭 → iTerm2 탭 → Claude 앱. 데스크톱 앱 환경을 물려받은 터미널 세션도 터미널로 간다
 *  - 창 이동의 마지막은 조상이 Claude.app·Warp.app·cmux.app일 때만, 데스크톱(실행 위치가 앱으로 확인됨)은 open -a Claude
 */
export function macCommands(request: OpenRequest, hasIterm: boolean): Command[] {
  if (request.action === 'resume') {
    if (!isSessionUuid(request.sessionId)) throw new Error('세션 id가 UUID가 아닙니다.');
    return [
      {
        file: OSASCRIPT,
        args: ['-e', MAC_TERMINAL_RESUME, request.cwd ?? '', request.sessionId],
        timeoutMs: MAC_TIMEOUT_MS,
      },
    ];
  }
  const pid = String(positivePid(request.pid));
  const commands: Command[] = [
    { file: OSASCRIPT, args: ['-e', MAC_TERMINAL_FOCUS, pid], timeoutMs: MAC_TIMEOUT_MS },
  ];
  if (hasIterm) {
    commands.push({
      file: OSASCRIPT,
      args: ['-e', MAC_ITERM_FOCUS, pid],
      timeoutMs: MAC_TIMEOUT_MS,
    });
  }
  commands.push(
    request.action === 'desktop'
      ? { file: MAC_OPEN, args: ['-a', 'Claude'], timeoutMs: LAUNCH_TIMEOUT_MS }
      : { file: OSASCRIPT, args: ['-e', MAC_APP_FOCUS, pid], timeoutMs: MAC_TIMEOUT_MS },
  );
  return commands;
}

export interface OpenerOptions {
  platform: NodeJS.Platform;
  run: RunCommand;
  env?: NodeJS.ProcessEnv;
  isFolder?: (path: string) => boolean;
  /** macOS에 iTerm2가 설치돼 있는가 */
  hasIterm?: () => boolean;
}

export class Opener {
  private readonly env: NodeJS.ProcessEnv;
  private readonly isFolder: (path: string) => boolean;
  private readonly hasIterm: () => boolean;

  constructor(private readonly options: OpenerOptions) {
    this.env = options.env ?? process.env;
    this.isFolder = options.isFolder ?? isExistingFolder;
    this.hasIterm = options.hasIterm ?? (() => isExistingFolder(ITERM_APP));
  }

  async open(request: OpenRequest): Promise<OpenResult> {
    const { platform } = this.options;
    if (platform !== 'win32' && platform !== 'darwin')
      return { ok: false, reason: 'unsupported_os' };
    if (request.action === 'resume' && !isSessionUuid(request.sessionId)) {
      return { ok: false, reason: 'invalid_session' };
    }
    if (request.action !== 'resume' && request.pid === null) {
      return { ok: false, reason: 'window_not_found' };
    }
    if (request.action === 'resume') {
      const absolute = platform === 'win32' ? win32.isAbsolute : posix.isAbsolute;
      if (!request.cwd || !absolute(request.cwd) || !this.isFolder(request.cwd)) {
        return { ok: false, reason: 'folder_missing' };
      }
    }
    return platform === 'win32' ? this.openWindows(request) : this.openMac(request);
  }

  private async openWindows(request: OpenRequest): Promise<OpenResult> {
    const result = await this.options.run(windowsCommand(request, systemRoot(this.env)));
    if (result === 'timeout') return { ok: false, reason: 'timeout' };
    if (result === 'error') return { ok: false, reason: 'launch_failed' };
    if (result === 0) return { ok: true };
    if (request.action !== 'resume') {
      return { ok: false, reason: FOCUS_EXIT[result] ?? 'launch_failed' };
    }
    return { ok: false, reason: 'launch_failed' };
  }

  private async openMac(request: OpenRequest): Promise<OpenResult> {
    let last: RunResult = 'error';
    for (const command of macCommands(request, this.hasIterm())) {
      last = await this.options.run(command);
      if (last === 0) return { ok: true };
      if (last === 'timeout') return { ok: false, reason: 'timeout' };
    }
    if (last === 'error') return { ok: false, reason: 'launch_failed' };
    return { ok: false, reason: request.action === 'focus' ? 'window_not_found' : 'launch_failed' };
  }
}

function isExistingFolder(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** 실제 실행기: 셸 없이 spawn, 창 숨김, 출력 버림, 시간 초과면 종료 */
export const runCommand: RunCommand = (command) =>
  new Promise((resolve) => {
    let settled = false;
    const done = (result: RunResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const child = spawn(command.file, command.args, {
      cwd: command.cwd,
      stdio: 'ignore',
      windowsHide: true,
      windowsVerbatimArguments: command.verbatim ?? false,
    });
    const timer = setTimeout(() => {
      child.kill();
      done('timeout');
    }, command.timeoutMs);
    child.on('error', () => done('error'));
    child.on('exit', (code) => done(code ?? 'error'));
  });
