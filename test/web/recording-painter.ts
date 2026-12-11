// 테스트용 Painter: 그린 것을 기록만 한다. 스킨·렌더러를 DOM 없이 검증한다.
import type { Painter, TextStyle } from '../../src/web/render/painter.js';

export interface RectCall {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  alpha: number;
}

export interface TextCall {
  value: string;
  x: number;
  y: number;
  style: TextStyle;
  alpha: number;
}

export class RecordingPainter implements Painter {
  readonly rects: RectCall[] = [];
  readonly texts: TextCall[] = [];
  private alpha = 1;

  rect(x: number, y: number, w: number, h: number, color: string): void {
    this.rects.push({ x: Math.round(x), y: Math.round(y), w, h, color, alpha: this.alpha });
  }

  text(value: string, x: number, y: number, style: TextStyle): void {
    this.texts.push({ value, x, y, style, alpha: this.alpha });
  }

  measure(value: string, style: TextStyle): number {
    return [...value].length * style.size * 0.6;
  }

  withAlpha(alpha: number, draw: () => void): void {
    const before = this.alpha;
    this.alpha = before * alpha;
    try {
      draw();
    } finally {
      this.alpha = before;
    }
  }
}
