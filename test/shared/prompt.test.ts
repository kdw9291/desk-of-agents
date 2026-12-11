import { describe, expect, it } from 'vitest';
import { classifyPrompt, MAX_PARSE_LENGTH } from '../../src/shared/prompt.js';

const fakeHash = (text: string): string => `h(${text})`;

describe('classifyPrompt', () => {
  it('일반 입력은 user 종류로 120자 미리보기를 남긴다', () => {
    // when
    const result = classifyPrompt('  테스트 돌려줘\n그리고 커밋  ', fakeHash);
    // then
    expect(result).toEqual({ kind: 'user', preview: '테스트 돌려줘 그리고 커밋' });
  });

  it('task-notification은 상태와 작업 id만 남긴다(출력 경로·요약 버림)', () => {
    // given
    const prompt = [
      '<task-notification>',
      '<task-id>b1nuzzta1</task-id>',
      '<tool-use-id>toolu_x</tool-use-id>',
      '<output-file>C:\\Users\\someone\\secret\\b1.output</output-file>',
      '<status>completed</status>',
      '<summary>Background command "sleep" completed</summary>',
      '</task-notification>',
    ].join('\n');
    // when
    const result = classifyPrompt(prompt, fakeHash);
    // then
    expect(result).toEqual({ kind: 'task', taskId: 'b1nuzzta1', status: 'completed' });
  });

  it('cross-session-message는 보낸 쪽 주소·이름·모드, 본문 미리보기, 본문 해시를 남긴다', () => {
    // given
    const prompt =
      '<cross-session-message from="uds:\\\\.\\pipe\\LOCAL\\cc-msg-abc" from-name="lab-c" from-mode="prompting">\nping from lab-c\n</cross-session-message>';
    // when
    const result = classifyPrompt(prompt, fakeHash);
    // then
    expect(result).toEqual({
      kind: 'message',
      from: 'uds:\\\\.\\pipe\\LOCAL\\cc-msg-abc',
      fromName: 'lab-c',
      fromMode: 'prompting',
      preview: 'ping from lab-c',
      bodyHash: 'h(ping from lab-c)',
    });
  });

  it('속성 값의 제어 문자를 지운다', () => {
    // given
    const prompt =
      '<cross-session-message from="x" from-name="ev\u001b[31mil" from-mode="p">hi</cross-session-message>';
    // then
    expect(classifyPrompt(prompt, fakeHash)).toMatchObject({ fromName: 'evil' });
  });

  it('닫는 태그가 없는 깨진 메시지 태그는 user 입력으로 본다', () => {
    // given
    const prompt = '<cross-session-message from="x">닫히지 않음';
    // then
    expect(classifyPrompt(prompt, fakeHash)).toMatchObject({ kind: 'user' });
  });

  it('속성이 없으면 빈 문자열로 둔다', () => {
    // given
    const prompt = '<cross-session-message>body</cross-session-message>';
    // then
    expect(classifyPrompt(prompt, fakeHash)).toMatchObject({
      kind: 'message',
      from: '',
      fromName: '',
      fromMode: '',
    });
  });

  it('64KB를 넘는 입력도 앞부분만 보고 빠르게 처리한다', () => {
    // given
    const prompt = `<cross-session-message from="${'"'.repeat(10)}${'a'.repeat(MAX_PARSE_LENGTH * 4)}`;
    const started = performance.now();
    // when
    const result = classifyPrompt(prompt, fakeHash);
    // then
    expect(result.kind).toBe('user');
    expect(performance.now() - started).toBeLessThan(200);
  });

  it('문자열이 아니면 빈 user 입력', () => {
    // then
    expect(classifyPrompt(undefined, fakeHash)).toEqual({ kind: 'user', preview: '' });
  });
});
