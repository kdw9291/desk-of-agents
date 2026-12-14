// Painter의 Canvas 2D 구현(DOM 의존). DOM 타입이 필요한 파일은 src/web/dom/ 과 index.ts에만 둔다.
import { fontOf, type Painter, type TextStyle } from '../render/painter.js';

/** 논리 좌표를 scale배 확대해 그리는 Canvas 2D 구현. 확대 시 픽셀이 뭉개지지 않게 보간을 끈다. */
export class CanvasPainter implements Painter {
  constructor(private readonly ctx: CanvasRenderingContext2D) {}

  /** 논리 크기(width×height)를 scale배 캔버스로 준비한다. 매 프레임 처음에 부른다 */
  begin(width: number, height: number, scale: number): void {
    const canvas = this.ctx.canvas;
    if (canvas.width !== width * scale || canvas.height !== height * scale) {
      canvas.width = width * scale;
      canvas.height = height * scale;
    }
    this.ctx.setTransform(scale, 0, 0, scale, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.globalAlpha = 1;
    this.ctx.clearRect(0, 0, width, height);
  }

  /** 캔버스 전체에 이미지 한 장을 기기 픽셀 그대로 깐다(배경 사진). 스킨은 쓰지 않는다 */
  backdrop(image: CanvasImageSource): void {
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.drawImage(image, 0, 0);
    this.ctx.restore();
  }

  rect(x: number, y: number, width: number, height: number, color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(Math.round(x), Math.round(y), width, height);
  }

  text(value: string, x: number, y: number, style: TextStyle): void {
    this.ctx.font = fontOf(style);
    this.ctx.fillStyle = style.color;
    this.ctx.textAlign = style.align ?? 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(value, x, y);
  }

  measure(value: string, style: TextStyle): number {
    this.ctx.font = fontOf(style);
    return this.ctx.measureText(value).width;
  }

  withAlpha(alpha: number, draw: () => void): void {
    const before = this.ctx.globalAlpha;
    this.ctx.globalAlpha = before * alpha;
    try {
      draw();
    } finally {
      this.ctx.globalAlpha = before;
    }
  }
}
