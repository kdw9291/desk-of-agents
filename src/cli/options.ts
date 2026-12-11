// CLI 인자 해석과 브라우저 실행 명령(순수 함수, 테스트 대상).
import { isValidPort } from '../shared/config.js';

export type Command = 'start' | 'help' | 'version' | 'install' | 'uninstall' | 'demo';

export interface CliOptions {
  command: Command;
  port: number | undefined;
  open: boolean;
  /** install/uninstall: 바뀔 내용만 보여 주고 쓰지 않음 */
  dryRun: boolean;
}

const SUBCOMMANDS: readonly string[] = ['install', 'uninstall', 'demo'];

export function parseArgs(args: readonly string[]): CliOptions | string {
  const options: CliOptions = { command: 'start', port: undefined, open: true, dryRun: false };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (i === 0 && arg !== undefined && SUBCOMMANDS.includes(arg)) {
      options.command = arg as Command;
    } else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--help' || arg === '-h') options.command = 'help';
    else if (arg === '--version' || arg === '-v') options.command = 'version';
    else if (arg === '--no-open') options.open = false;
    else if (arg === '--port') {
      const port = Number(args[i + 1]);
      if (!isValidPort(port)) return '--port 는 1024~65535 사이 정수여야 합니다.';
      options.port = port;
      i += 1;
    } else return `알 수 없는 인자: ${String(arg)}`;
  }
  const isSetup = options.command === 'install' || options.command === 'uninstall';
  if (options.dryRun && !isSetup) return '--dry-run 은 install·uninstall 에서만 씁니다.';
  if (isSetup && (options.port !== undefined || !options.open)) {
    return `${options.command} 에는 --port·--no-open 을 쓰지 않습니다.`;
  }
  return options;
}

/**
 * 기본 브라우저로 연다. 셸을 거치지 않고 인자 배열로 실행한다.
 * URL은 우리가 만든 고정 형식(http://127.0.0.1:<검증된 포트>/)뿐이다.
 */
export function browserCommand(url: string, platform = process.platform): [string, string[]] {
  if (!/^http:\/\/127\.0\.0\.1:\d{4,5}\/$/.test(url)) throw new Error('허용되지 않은 URL');
  if (platform === 'win32') return ['rundll32', ['url.dll,FileProtocolHandler', url]];
  if (platform === 'darwin') return ['open', [url]];
  return ['xdg-open', [url]];
}
