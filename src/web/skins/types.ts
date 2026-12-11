// 스킨 = 장면 모델을 그리는 전략(Strategy). 오피스와 주방이 같은 인터페이스를 구현한다.
// 스킨은 장면 모델(scene/)과 Painter만 안다. 상태 머신·이벤트·서버·DOM은 모른다(ESLint로 강제).
import type { SessionStatus } from '../../shared/view.js';
import type { Painter } from '../render/painter.js';
import type {
  FlightModel,
  HelperModel,
  LinkModel,
  SceneModel,
  SummaryModel,
} from '../scene/model.js';
import type { Geometry, Layout, PlacedStation } from '../scene/layout.js';
import type { Chip } from '../palette.js';

export type SkinId = 'office' | 'kitchen';

/** 그릴 때 함께 받는 시각 정보(초 단위 애니메이션 시계와 실제 시각) */
export interface Frame {
  /** 애니메이션용 경과 초 */
  t: number;
  /** 현재 시각(ms). 연출 종료 시각 비교 등에 쓴다 */
  now: number;
  /** 마우스가 올라간 스테이션 id(연결선 표시). 없으면 생략 */
  focusId?: string | null;
}

export interface Skin {
  readonly id: SkinId;
  /** 설정 화면에 보일 이름 */
  readonly label: string;
  readonly geometry: Geometry;
  /** 상태 칩 색. 모든 조합이 명도 대비 4.5:1 이상이어야 한다(테스트) */
  readonly chips: Readonly<Record<SessionStatus, Chip>>;
  /** 메시지가 출발·도착하는 칸 안의 기준점 */
  readonly messageAnchor: { x: number; y: number };
  /** 화면에 없는 상대와의 메시지가 들어오고 나가는 문(입구)의 장면 좌표 */
  readonly doorAnchor: { x: number; y: number };

  drawBackground(painter: Painter, layout: Layout, frame: Frame): void;
  drawStation(painter: Painter, placed: PlacedStation, frame: Frame): void;
  drawHelper(
    painter: Painter,
    helper: HelperModel,
    index: number,
    placed: PlacedStation,
    frame: Frame,
  ): void;
  /** progress: 0(출발)~1(도착) */
  drawMessage(
    painter: Painter,
    flight: FlightModel,
    from: { x: number; y: number },
    to: { x: number; y: number },
    progress: number,
  ): void;
  /** 답을 기다리는 메시지 연결선(from이 보낸 쪽, to가 답해야 할 쪽) */
  drawLink(
    painter: Painter,
    from: { x: number; y: number },
    to: { x: number; y: number },
    direction: LinkModel['direction'],
    frame: Frame,
  ): void;
  drawSummary(painter: Painter, summary: SummaryModel, layout: Layout, frame: Frame): void;
}

export type { SceneModel };
