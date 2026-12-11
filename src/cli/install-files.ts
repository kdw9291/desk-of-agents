// install/uninstall 파일 작업: settings.json 읽기·백업·원자적 쓰기, collector 복사·삭제.
// 병합 규칙은 install.ts(순수 함수)에 있다. 경로는 모두 인자로 받아 테스트에서 임시 폴더를 쓴다.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { addHooks, collectorCommand, removeHooks, SettingsError } from './install.js';

export const COLLECTOR_FILE = 'collector.mjs';
export const SETTINGS_FILE = 'settings.json';

export interface InstallPaths {
  /** ~/.claude */
  claudeDir: string;
  /** ~/.desk-of-agents(DESK_OF_AGENTS_HOME으로 바꿀 수 있음) */
  appDir: string;
  /** 패키지에 든 collector 번들(dist/collector.mjs) */
  collectorSource: string;
}

export interface RunOptions {
  dryRun: boolean;
  now: Date;
}

export interface Report {
  settingsPath: string;
  collectorPath: string;
  /** 바뀐(바뀔) hook 이벤트 */
  changed: string[];
  /** 만든 백업 파일. 원래 파일이 없었거나 바뀐 것이 없으면 null */
  backupPath: string | null;
  dryRun: boolean;
}

function readSettings(path: string): unknown {
  if (!existsSync(path)) return undefined;
  const text = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  if (text.trim() === '') return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new SettingsError(
      `${path} 가 올바른 JSON이 아니라서 건드리지 않았습니다. 파일을 고친 뒤 다시 실행해 주세요.`,
    );
  }
}

function stamp(now: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return (
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-` +
    `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  );
}

/** 원래 파일을 같은 폴더에 복사해 둔다. 이름이 겹치면 번호를 붙인다 */
function backup(path: string, now: Date): string | null {
  if (!existsSync(path)) return null;
  const base = `${path}.desk-of-agents-${stamp(now)}`;
  let target = `${base}.bak`;
  for (let i = 2; existsSync(target); i += 1) target = `${base}-${i}.bak`;
  copyFileSync(path, target);
  return target;
}

/** 임시 파일에 쓴 뒤 이름을 바꾼다(쓰다가 끊겨도 원래 파일이 반쯤 남지 않게) */
function writeJsonAtomic(path: string, value: unknown): void {
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  renameSync(temp, path);
}

export function install(paths: InstallPaths, options: RunOptions): Report {
  const settingsPath = join(paths.claudeDir, SETTINGS_FILE);
  const collectorPath = join(paths.appDir, COLLECTOR_FILE);
  if (!existsSync(paths.collectorSource)) {
    throw new SettingsError(`collector 파일이 없습니다: ${paths.collectorSource}`);
  }
  // 쓰기 전에 모두 검사한다: 설정이 깨졌으면 collector도 복사하지 않는다.
  const result = addHooks(readSettings(settingsPath), collectorCommand(collectorPath));
  const report: Report = {
    settingsPath,
    collectorPath,
    changed: result.changed,
    backupPath: null,
    dryRun: options.dryRun,
  };
  if (options.dryRun) return report;

  mkdirSync(paths.appDir, { recursive: true });
  copyFileSync(paths.collectorSource, collectorPath);
  if (result.changed.length > 0) {
    mkdirSync(paths.claudeDir, { recursive: true });
    report.backupPath = backup(settingsPath, options.now);
    writeJsonAtomic(settingsPath, result.settings);
  }
  return report;
}

export function uninstall(paths: InstallPaths, options: RunOptions): Report {
  const settingsPath = join(paths.claudeDir, SETTINGS_FILE);
  const collectorPath = join(paths.appDir, COLLECTOR_FILE);
  const result = removeHooks(readSettings(settingsPath));
  const report: Report = {
    settingsPath,
    collectorPath,
    changed: result.changed,
    backupPath: null,
    dryRun: options.dryRun,
  };
  if (options.dryRun) return report;

  if (result.changed.length > 0) {
    report.backupPath = backup(settingsPath, options.now);
    writeJsonAtomic(settingsPath, result.settings);
  }
  // hook을 먼저 지운 뒤 collector를 지운다(반대 순서면 남은 hook이 없는 파일을 실행하려 한다).
  rmSync(collectorPath, { force: true });
  return report;
}
