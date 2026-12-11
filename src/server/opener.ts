// 책상 클릭으로 세션 창을 연다: 외부 프로그램을 실행하는 유일한 곳.
// 근거: .dev-flow/research/05-open-session.md, 위협 모델 04-data-privacy.md §5
//
// 안전 규칙
//  - OS 프로그램(cmd.exe, powershell.exe)은 절대 경로로 부른다. PATH의 같은 이름 프로그램을 막는다.
//  - 셸 문자열에 들어가는 외부 값은 정규식으로 검증한 세션 UUID와 정수 pid뿐이다.
//    작업 폴더는 명령 문자열이 아니라 spawn의 cwd 옵션으로만 넘긴다.
//  - 실제 실행은 주입받은 run이 한다(테스트에서는 아무것도 실행하지 않는다). 모든 실행에 타임아웃.
//  - Windows 외 OS는 실기기 확인 전이라 실행하지 않는다.
import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { isAbsolute, win32 } from 'node:path';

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
 * claude pid의 콘솔에 붙어 그 콘솔을 가진 창(Windows Terminal이면 WT 창)을 앞으로 가져온다.
 * pid가 이미 끝나 다른 프로그램에 재사용됐을 수 있어 프로세스 이름이 claude·node일 때만 붙는다.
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
[void][DeskOfAgents.Win]::FreeConsole()
if (-not [DeskOfAgents.Win]::AttachConsole(${pid})) { exit 3 }
$h = [DeskOfAgents.Win]::GetConsoleWindow()
[void][DeskOfAgents.Win]::FreeConsole()
if ($h -eq [IntPtr]::Zero) { exit 3 }
$owner = [DeskOfAgents.Win]::GetWindow($h, 4)
if ($owner -ne [IntPtr]::Zero) { $h = $owner }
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

/**
 * 데스크톱 앱 세션: 세션 프로세스(claude.exe)에는 창이 없고, 부모를 따라 올라가면 앱 창(Claude.exe)이 있다.
 * 이름이 claude인 조상 중 처음 창을 가진 것을 앞으로 가져온다(최대 4단계).
 * 실행 중인 세션에 `claude --desktop --resume`을 쓰면 아무 일도 일어나지 않아(실측) 앱 창만 앞으로 가져온다.
 * 종료 코드: 0 성공, 3 창 없음, 4 앞으로 못 가져옴
 */
export function appFocusScript(pid: number): string {
  if (!Number.isInteger(pid) || pid <= 0) throw new Error('pid는 양의 정수여야 합니다.');
  return `$ErrorActionPreference = 'Stop'
Add-Type -Namespace DeskOfAgents -Name App -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
'@
$current = ${pid}
$h = [IntPtr]::Zero
for ($i = 0; $i -lt 4 -and $current -gt 0; $i++) {
  $p = Get-Process -Id $current -ErrorAction SilentlyContinue
  if (-not $p -or $p.ProcessName -ne 'claude') { break }
  if ($p.MainWindowHandle -ne [IntPtr]::Zero) { $h = $p.MainWindowHandle; break }
  $current = [int](Get-CimInstance Win32_Process -Filter "ProcessId=$current").ParentProcessId
}
if ($h -eq [IntPtr]::Zero) { exit 3 }
if ([DeskOfAgents.App]::IsIconic($h)) { [void][DeskOfAgents.App]::ShowWindow($h, 9) }
[void][DeskOfAgents.App]::SetForegroundWindow($h)
if ([DeskOfAgents.App]::GetForegroundWindow() -ne $h) {
  [DeskOfAgents.App]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
  [DeskOfAgents.App]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
  [void][DeskOfAgents.App]::SetForegroundWindow($h)
}
if ([DeskOfAgents.App]::GetForegroundWindow() -ne $h) { exit 4 }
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
    const script = request.action === 'focus' ? focusScript : appFocusScript;
    return {
      file: win32.join(system32, 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      args: [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-EncodedCommand',
        encodePowerShell(script(request.pid ?? 0)),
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
 * macOS: 새 Terminal 창에서 이어 열기. 폴더와 id는 AppleScript 소스가 아니라 argv로 넘기고
 * 스크립트 안에서 quoted form of로 셸 인용한다. 실기기 확인 전이라 아직 실행하지 않는다.
 */
export function macResumeCommand(request: OpenRequest): Command {
  if (!isSessionUuid(request.sessionId)) throw new Error('세션 id가 UUID가 아닙니다.');
  const script = [
    'on run argv',
    'set dirPath to item 1 of argv',
    'set sid to item 2 of argv',
    'tell application "Terminal"',
    'do script "cd " & quoted form of dirPath & " && claude --resume " & quoted form of sid',
    'activate',
    'end tell',
    'end run',
  ].join('\n');
  return {
    file: '/usr/bin/osascript',
    args: ['-e', script, request.cwd ?? '', request.sessionId],
    timeoutMs: LAUNCH_TIMEOUT_MS,
  };
}

export interface OpenerOptions {
  platform: NodeJS.Platform;
  run: RunCommand;
  env?: NodeJS.ProcessEnv;
  isFolder?: (path: string) => boolean;
}

export class Opener {
  private readonly env: NodeJS.ProcessEnv;
  private readonly isFolder: (path: string) => boolean;

  constructor(private readonly options: OpenerOptions) {
    this.env = options.env ?? process.env;
    this.isFolder = options.isFolder ?? isExistingFolder;
  }

  async open(request: OpenRequest): Promise<OpenResult> {
    if (this.options.platform !== 'win32') return { ok: false, reason: 'unsupported_os' };
    if (request.action === 'resume' && !isSessionUuid(request.sessionId)) {
      return { ok: false, reason: 'invalid_session' };
    }
    if (request.action !== 'resume' && request.pid === null) {
      return { ok: false, reason: 'window_not_found' };
    }
    if (request.action === 'resume') {
      if (!request.cwd || !isAbsolute(request.cwd) || !this.isFolder(request.cwd)) {
        return { ok: false, reason: 'folder_missing' };
      }
    }
    const result = await this.options.run(windowsCommand(request, systemRoot(this.env)));
    if (result === 'timeout') return { ok: false, reason: 'timeout' };
    if (result === 'error') return { ok: false, reason: 'launch_failed' };
    if (result === 0) return { ok: true };
    if (request.action !== 'resume')
      return { ok: false, reason: FOCUS_EXIT[result] ?? 'launch_failed' };
    return { ok: false, reason: 'launch_failed' };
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
