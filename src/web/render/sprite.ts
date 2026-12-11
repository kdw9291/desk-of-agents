// 팔레트 문자 기반 스프라이트. 그림을 문자열 행으로 적고, 문자→색은 그릴 때 정한다.
// 같은 그림에 팔레트만 바꿔 셔츠·머리색을 달리하거나(세션마다), 스킨마다 다른 색을 입힌다.
import type { Painter } from './painter.js';

/** '.'은 투명 */
export const TRANSPARENT = '.';

interface Run {
  x: number;
  y: number;
  length: number;
  key: string;
}

export interface Sprite {
  readonly width: number;
  readonly height: number;
  /** 같은 문자의 가로 연속 구간. 그릴 때 사각형 하나로 그린다 */
  readonly runs: readonly Run[];
  readonly keys: ReadonlySet<string>;
}

export type Palette = Readonly<Record<string, string>>;

export function defineSprite(rows: readonly string[]): Sprite {
  const width = rows[0]?.length ?? 0;
  if (width === 0) throw new Error('빈 스프라이트');
  const runs: Run[] = [];
  const keys = new Set<string>();
  rows.forEach((row, y) => {
    if (row.length !== width) throw new Error(`${y}행 길이 ${row.length} ≠ ${width}`);
    let x = 0;
    while (x < width) {
      const key = row[x] ?? TRANSPARENT;
      let end = x + 1;
      while (end < width && row[end] === key) end += 1;
      if (key !== TRANSPARENT) {
        runs.push({ x, y, length: end - x, key });
        keys.add(key);
      }
      x = end;
    }
  });
  return { width, height: rows.length, runs, keys };
}

export interface DrawOptions {
  flipX?: boolean;
  /** 정수배 확대(큰 소품용). 기본 1 */
  scale?: number;
}

/** 팔레트에 없는 문자가 있으면 오류(그림이 조용히 빠지는 실수 방지) */
export function drawSprite(
  painter: Painter,
  sprite: Sprite,
  x: number,
  y: number,
  palette: Palette,
  options: DrawOptions = {},
): void {
  const scale = options.scale ?? 1;
  for (const run of sprite.runs) {
    const color = palette[run.key];
    if (color === undefined) throw new Error(`팔레트에 '${run.key}' 없음`);
    const rx = options.flipX ? sprite.width - run.x - run.length : run.x;
    painter.rect(x + rx * scale, y + run.y * scale, run.length * scale, scale, color);
  }
}

/** 팔레트 일부를 바꾼 새 팔레트 */
export function withColors(base: Palette, overrides: Palette): Palette {
  return { ...base, ...overrides };
}
