// Windows에서 claude가 npm 설치(claude.cmd)일 때 실제 .cmd 파일을 셸로 다시 실행하는지 확인한다.
// 가짜 claude.cmd만 있는 폴더를 PATH로 두고 runClaudeAgents를 실제로 실행한다(Windows에서만).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runClaudeAgents } from '../../src/server/reconciler.js';

const isWindows = process.platform === 'win32';

describe.skipIf(!isWindows)('runClaudeAgents (Windows .cmd)', () => {
  let dir: string;
  let savedPath: string | undefined;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'doa-cmd-'));
    savedPath = process.env['PATH'];
  });

  afterEach(() => {
    process.env['PATH'] = savedPath;
    rmSync(dir, { recursive: true, force: true });
  });

  it('claude.exe 없이 claude.cmd만 있으면 셸로 다시 실행해 출력을 받는다', async () => {
    // given: 받은 인자를 그대로 JSON에 담아 돌려주는 claude.cmd
    writeFileSync(join(dir, 'claude.cmd'), '@echo off\r\necho {"agents":[],"args":"%*"}\r\n');
    process.env['PATH'] = dir;
    // when
    const out = await runClaudeAgents();
    // then
    expect(JSON.parse(out)).toEqual({ agents: [], args: 'agents --json' });
  });

  it('claude가 아예 없으면 원래 오류(ENOENT)로 실패한다', async () => {
    // given
    process.env['PATH'] = dir;
    // when / then
    await expect(runClaudeAgents()).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
