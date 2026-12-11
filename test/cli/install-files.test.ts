import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HOOK_EVENTS, SettingsError } from '../../src/cli/install.js';
import { install, uninstall, type InstallPaths } from '../../src/cli/install-files.js';

const NOW = new Date(2026, 11, 10, 9, 5, 7);
let root: string;
let paths: InstallPaths;

function settingsPath(): string {
  return join(paths.claudeDir, 'settings.json');
}

function readSettings(): Record<string, unknown> {
  return JSON.parse(readFileSync(settingsPath(), 'utf8')) as Record<string, unknown>;
}

function backups(): string[] {
  return readdirSync(paths.claudeDir).filter((f) => f.endsWith('.bak'));
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'doa-install-'));
  paths = {
    claudeDir: join(root, 'home', '.claude'),
    appDir: join(root, 'home', '.desk-of-agents'),
    collectorSource: join(root, 'pkg', 'collector.mjs'),
  };
  mkdirSync(join(root, 'pkg'));
  writeFileSync(paths.collectorSource, '// collector');
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('install', () => {
  it('설정 파일이 없으면 만들고 collector를 복사한다(백업 없음)', () => {
    // when
    const report = install(paths, { dryRun: false, now: NOW });
    // then
    expect(report.changed).toEqual([...HOOK_EVENTS]);
    expect(report.backupPath).toBeNull();
    expect(readFileSync(join(paths.appDir, 'collector.mjs'), 'utf8')).toBe('// collector');
    const hooks = readSettings()['hooks'] as Record<string, unknown>;
    expect(Object.keys(hooks)).toEqual([...HOOK_EVENTS]);
    expect(JSON.stringify(hooks['Stop'])).toContain('.desk-of-agents/collector.mjs');
  });

  it('기존 설정을 백업하고 보존한다(BOM이 있어도 읽는다)', () => {
    // given
    mkdirSync(paths.claudeDir, { recursive: true });
    writeFileSync(settingsPath(), `\uFEFF${JSON.stringify({ model: 'opus' })}`);
    // when
    const report = install(paths, { dryRun: false, now: NOW });
    // then
    expect(report.backupPath).toBe(`${settingsPath()}.desk-of-agents-20261210-090507.bak`);
    expect(readFileSync(report.backupPath ?? '', 'utf8')).toContain('"model":"opus"');
    expect(readSettings()['model']).toBe('opus');
  });

  it('두 번 실행해도 설정을 다시 쓰지 않고 백업도 만들지 않는다', () => {
    // given
    install(paths, { dryRun: false, now: NOW });
    const first = readFileSync(settingsPath(), 'utf8');
    // when
    const report = install(paths, { dryRun: false, now: NOW });
    // then
    expect(report.changed).toEqual([]);
    expect(backups()).toEqual([]);
    expect(readFileSync(settingsPath(), 'utf8')).toBe(first);
  });

  it('--dry-run이면 아무것도 쓰지 않고 바뀔 이벤트만 알려 준다', () => {
    // when
    const report = install(paths, { dryRun: true, now: NOW });
    // then
    expect(report.changed).toHaveLength(15);
    expect(existsSync(settingsPath())).toBe(false);
    expect(existsSync(paths.appDir)).toBe(false);
  });

  it('JSON이 깨져 있으면 설정도 collector도 건드리지 않는다', () => {
    // given
    mkdirSync(paths.claudeDir, { recursive: true });
    writeFileSync(settingsPath(), '{ "model": ');
    // then
    expect(() => install(paths, { dryRun: false, now: NOW })).toThrow(SettingsError);
    expect(readFileSync(settingsPath(), 'utf8')).toBe('{ "model": ');
    expect(existsSync(paths.appDir)).toBe(false);
    expect(backups()).toEqual([]);
  });

  it('같은 초에 두 번 백업하면 번호를 붙인다', () => {
    // given
    mkdirSync(paths.claudeDir, { recursive: true });
    writeFileSync(settingsPath(), '{}');
    install(paths, { dryRun: false, now: NOW });
    // when
    const report = uninstall(paths, { dryRun: false, now: NOW });
    // then
    expect(report.backupPath).toBe(`${settingsPath()}.desk-of-agents-20261210-090507-2.bak`);
  });
});

describe('uninstall', () => {
  it('우리 hook과 collector만 지우고 다른 설정은 원래대로 돌려 놓는다', () => {
    // given
    mkdirSync(paths.claudeDir, { recursive: true });
    const original = {
      model: 'opus',
      hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] },
    };
    writeFileSync(settingsPath(), JSON.stringify(original));
    install(paths, { dryRun: false, now: NOW });
    // when
    const report = uninstall(paths, { dryRun: false, now: new Date(2026, 11, 10, 9, 6, 0) });
    // then
    expect(report.changed).toEqual([...HOOK_EVENTS]);
    expect(readSettings()).toEqual(original);
    expect(existsSync(join(paths.appDir, 'collector.mjs'))).toBe(false);
    expect(backups()).toHaveLength(2);
  });

  it('설치한 적 없으면 설정을 쓰지 않는다', () => {
    // when
    const report = uninstall(paths, { dryRun: false, now: NOW });
    // then
    expect(report.changed).toEqual([]);
    expect(existsSync(settingsPath())).toBe(false);
  });

  it('--dry-run이면 지우지 않는다', () => {
    // given
    install(paths, { dryRun: false, now: NOW });
    // when
    uninstall(paths, { dryRun: true, now: NOW });
    // then
    expect(existsSync(join(paths.appDir, 'collector.mjs'))).toBe(true);
    expect(Object.keys(readSettings()['hooks'] as object)).toHaveLength(15);
  });
});
