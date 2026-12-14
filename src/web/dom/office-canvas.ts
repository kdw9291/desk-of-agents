// 픽셀 사무실 Canvas 루프. 장면 모델(SceneBuilder)은 뷰가 올 때마다 갱신하고,
// 그리기는 초당 12프레임으로 제한한다(픽셀 애니메이션엔 충분하고 CPU를 아낀다).
// 탭이 가려지면 requestAnimationFrame이 멈추므로 따로 처리하지 않는다.
import type { OfficeView } from '../../shared/view.js';
import { renderScene } from '../render/renderer.js';
import type { Arrangement } from '../scene/arrange.js';
import { SceneBuilder } from '../scene/builder.js';
import { clientToLogical, layoutScene, stationAt, type Layout } from '../scene/layout.js';
import type { Skin } from '../skins/types.js';
import { CanvasPainter } from './canvas-painter.js';
import type { PhotoBackdrop } from './photo-backdrop.js';

const FPS = 12;

export class OfficeCanvas {
  private readonly builder = new SceneBuilder();
  private readonly painter: CanvasPainter;
  private lastStep = -1;
  private readonly reduceMotion: boolean;
  /** 마지막으로 그린 배치(마우스 위치 판정용) */
  private layout: Layout | null = null;
  private focusId: string | null = null;
  /** 스킨보다 먼저 까는 배경 사진(사진을 쓰는 스킨일 때만) */
  private backdrop: PhotoBackdrop | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private skin: Skin,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D를 쓸 수 없습니다');
    this.painter = new CanvasPainter(ctx);
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame((ms) => this.frame(ms));
  }

  update(view: OfficeView): void {
    this.builder.update(view, Date.now());
    this.lastStep = -1;
  }

  /** 정렬·숨기기를 바꾼다(다음 프레임부터 반영) */
  setArrangement(arrangement: Arrangement): void {
    this.builder.setArrangement(arrangement);
    this.lastStep = -1;
  }

  /** 스킨만 바꾼다. 장면(날아가는 메시지 등)은 builder에 그대로 있다 */
  setSkin(skin: Skin): void {
    this.skin = skin;
    this.lastStep = -1;
  }

  /** 배경 사진을 깔거나(사진을 쓰는 스킨) 걷는다 */
  setBackdrop(backdrop: PhotoBackdrop | null): void {
    this.backdrop = backdrop;
    this.lastStep = -1;
  }

  /** 마우스가 올라간 책상(답 대기 연결선 표시). 바뀔 때만 다시 그린다 */
  setFocus(id: string | null): void {
    if (id === this.focusId) return;
    this.focusId = id;
    this.lastStep = -1;
  }

  /** 화면 좌표(clientX/Y) 아래 책상의 세션 id. 없으면 null */
  stationIdAt(clientX: number, clientY: number): string | null {
    if (!this.layout) return null;
    const point = clientToLogical(
      this.layout,
      this.canvas.getBoundingClientRect(),
      clientX,
      clientY,
    );
    return stationAt(this.layout, point.x, point.y)?.station.id ?? null;
  }

  private frame(ms: number): void {
    const step = Math.floor(ms / (1000 / FPS));
    if (step !== this.lastStep) {
      this.lastStep = step;
      const now = Date.now();
      const scene = this.builder.scene(now);
      const { geometry } = this.skin;
      const layout = layoutScene(scene, geometry);
      this.layout = layout;
      this.painter.begin(layout.width, layout.height, geometry.scale);
      const photo = this.backdrop?.render(
        layout.width * geometry.scale,
        layout.height * geometry.scale,
        layout.width,
        layout.height,
      );
      if (photo) this.painter.backdrop(photo);
      // 움직임 줄이기 설정이면 시계를 멈춘다(상태 표시는 그대로).
      renderScene(this.painter, this.skin, scene, {
        t: this.reduceMotion ? 0 : ms / 1000,
        now,
        focusId: this.focusId,
      });
    }
    requestAnimationFrame((next) => this.frame(next));
  }
}
