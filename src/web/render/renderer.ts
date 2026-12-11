// 장면 하나를 스킨으로 그리는 순서를 정한다(배경 → 스테이션 → 보조 → 메시지 → 요약).
// 스킨이 바뀌어도 이 순서와 장면 모델은 그대로다.
import { anchorOf, layoutScene, type Layout } from '../scene/layout.js';
import type { SceneModel } from '../scene/model.js';
import type { Frame, Skin } from '../skins/types.js';
import type { Painter } from './painter.js';

export function renderScene(painter: Painter, skin: Skin, scene: SceneModel, frame: Frame): Layout {
  const layout = layoutScene(scene, skin.geometry);
  skin.drawBackground(painter, layout, frame);
  for (const placed of layout.placed) {
    skin.drawStation(painter, placed, frame);
    placed.station.helpers.forEach((helper, index) =>
      skin.drawHelper(painter, helper, index, placed, frame),
    );
  }
  const byId = new Map(layout.placed.map((p) => [p.station.id, p]));
  const endpoint = (id: string | null): { x: number; y: number } | null => {
    if (id === null) return skin.doorAnchor;
    const placed = byId.get(id);
    return placed ? anchorOf(placed.rect, skin.messageAnchor) : null;
  };
  // 마우스가 올라간 책상의 답 대기 연결선. 보낸 쪽 → 받은 쪽 방향으로 그린다.
  const focus = frame.focusId ? byId.get(frame.focusId) : undefined;
  if (focus) {
    const self = anchorOf(focus.rect, skin.messageAnchor);
    for (const link of focus.station.links) {
      const peer = byId.get(link.peerId);
      if (!peer) continue;
      const other = anchorOf(peer.rect, skin.messageAnchor);
      const [from, to] = link.direction === 'in' ? [other, self] : [self, other];
      skin.drawLink(painter, from, to, link.direction, frame);
    }
  }
  for (const flight of scene.flights) {
    // 차례를 기다리는 비행은 아직 그리지 않는다.
    if (frame.now < flight.startedAt) continue;
    const from = endpoint(flight.fromId);
    const to = endpoint(flight.toId);
    if (!from || !to) continue;
    const progress = Math.min(1, (frame.now - flight.startedAt) / flight.durationMs);
    skin.drawMessage(painter, flight, from, to, progress);
  }
  skin.drawSummary(painter, scene.summary, layout, frame);
  return layout;
}
