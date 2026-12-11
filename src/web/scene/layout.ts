// 배치: 스킨이 정한 칸 크기로 스테이션 위치를 계산한다(순수 함수).
// 칸 크기만 스킨마다 다르고 계산 방법은 같으므로 공통으로 둔다.
import type { SceneModel, StationModel } from './model.js';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 스킨이 정하는 화면 기하(논리 픽셀) */
export interface Geometry {
  /** 장면 논리 폭 */
  width: number;
  /** 화면에 그릴 때 확대 배율(정수) */
  scale: number;
  /** 스테이션 한 칸 */
  cell: { width: number; height: number };
  /** 위쪽 고정 영역(벽, 티켓 레일 등) 높이 */
  header: number;
  /** 아래쪽 고정 영역(요약줄, 심사대 등) 높이 */
  footer: number;
  /** 좌우 여백 */
  margin: number;
  /** 스테이션이 하나도 없을 때도 유지할 최소 행 수 */
  minRows: number;
}

export interface PlacedStation {
  station: StationModel;
  rect: Rect;
}

export interface Layout {
  width: number;
  height: number;
  columns: number;
  placed: PlacedStation[];
  /** 스테이션 영역(머리와 바닥 사이) */
  floor: Rect;
}

export function columnsFor(geometry: Geometry): number {
  return Math.max(1, Math.floor((geometry.width - geometry.margin * 2) / geometry.cell.width));
}

export function layoutScene(scene: SceneModel, geometry: Geometry): Layout {
  const columns = columnsFor(geometry);
  const rows = Math.max(geometry.minRows, Math.ceil(scene.stations.length / columns));
  // 칸 격자를 가운데 정렬한다(스테이션 수와 무관하게 열 위치가 고정되도록).
  const left = Math.floor((geometry.width - columns * geometry.cell.width) / 2);
  const floor: Rect = {
    x: 0,
    y: geometry.header,
    width: geometry.width,
    height: rows * geometry.cell.height,
  };
  const placed = scene.stations.map((station, index) => ({
    station,
    rect: {
      x: left + (index % columns) * geometry.cell.width,
      y: geometry.header + Math.floor(index / columns) * geometry.cell.height,
      width: geometry.cell.width,
      height: geometry.cell.height,
    },
  }));
  return {
    width: geometry.width,
    height: geometry.header + floor.height + geometry.footer,
    columns,
    placed,
    floor,
  };
}

/** 논리 좌표의 스테이션(툴팁·클릭 판정). 없으면 null */
export function stationAt(layout: Layout, x: number, y: number): PlacedStation | null {
  return (
    layout.placed.find(
      ({ rect }) =>
        x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height,
    ) ?? null
  );
}

/**
 * 화면에 표시된 캔버스(CSS 픽셀) 위의 점을 장면 논리 좌표로. 캔버스는 폭 100%로 늘어나므로
 * 표시 크기와 논리 크기의 비율로 나눈다. box는 getBoundingClientRect() 값.
 */
export function clientToLogical(
  layout: Pick<Layout, 'width' | 'height'>,
  box: { left: number; top: number; width: number; height: number },
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  if (box.width <= 0 || box.height <= 0) return { x: -1, y: -1 };
  return {
    x: ((clientX - box.left) * layout.width) / box.width,
    y: ((clientY - box.top) * layout.height) / box.height,
  };
}

/** 칸 안의 기준점(스킨이 정한 오프셋) — 메시지 비행 출발·도착점 등 */
export function anchorOf(rect: Rect, offset: { x: number; y: number }): { x: number; y: number } {
  return { x: rect.x + offset.x, y: rect.y + offset.y };
}
