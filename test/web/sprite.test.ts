import { describe, expect, it } from 'vitest';
import { defineSprite, drawSprite } from '../../src/web/render/sprite.js';
import { RecordingPainter } from './recording-painter.js';

describe('defineSprite', () => {
  it('같은 문자의 가로 연속을 한 구간으로 묶고 투명은 건너뛴다', () => {
    // when
    const sprite = defineSprite(['.AAB', 'CC..']);
    // then
    expect(sprite.width).toBe(4);
    expect(sprite.height).toBe(2);
    expect(sprite.runs).toEqual([
      { x: 1, y: 0, length: 2, key: 'A' },
      { x: 3, y: 0, length: 1, key: 'B' },
      { x: 0, y: 1, length: 2, key: 'C' },
    ]);
    expect([...sprite.keys].sort()).toEqual(['A', 'B', 'C']);
  });

  it.each([[['AA', 'A']], [[]], [['']]])('행 길이가 다르거나 비면 오류 %o', (rows) => {
    // then
    expect(() => defineSprite(rows)).toThrow();
  });
});

describe('drawSprite', () => {
  const sprite = defineSprite(['AAB']);

  it('구간마다 사각형 하나를 팔레트 색으로 그린다', () => {
    // given
    const painter = new RecordingPainter();
    // when
    drawSprite(painter, sprite, 10, 20, { A: '#111', B: '#222' });
    // then
    expect(painter.rects).toEqual([
      { x: 10, y: 20, w: 2, h: 1, color: '#111', alpha: 1 },
      { x: 12, y: 20, w: 1, h: 1, color: '#222', alpha: 1 },
    ]);
  });

  it('좌우 반전과 정수배 확대', () => {
    // given
    const painter = new RecordingPainter();
    // when
    drawSprite(painter, sprite, 0, 0, { A: '#111', B: '#222' }, { flipX: true, scale: 2 });
    // then
    expect(painter.rects).toEqual([
      { x: 2, y: 0, w: 4, h: 2, color: '#111', alpha: 1 },
      { x: 0, y: 0, w: 2, h: 2, color: '#222', alpha: 1 },
    ]);
  });

  it('팔레트에 없는 문자가 있으면 오류', () => {
    // then
    expect(() => drawSprite(new RecordingPainter(), sprite, 0, 0, { A: '#111' })).toThrow("'B'");
  });
});
