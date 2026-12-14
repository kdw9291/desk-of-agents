// 오피스 스킨(시안 B): 세션 = 책상과 직원, 서브에이전트 = 옆에 선 보조 직원, 메시지 = 편지 봉투.
// 원칙: 이름표는 작게, 말풍선은 할 말이 있을 때만, 주의가 필요한 책상만 러그로 강조, 요약은 위쪽 HUD.
// 좌표는 모두 칸 안 상대 좌표다(테스트로 칸 밖을 넘지 않음을 확인).
import type { SessionStatus } from '../../../shared/view.js';
import { formatDuration } from '../../format.js';
import { t as tr } from '../../i18n.js';
import { STATUS_CHIPS } from '../../palette.js';
import type { Painter, TextStyle } from '../../render/painter.js';
import {
  fitText,
  outlined as outlinedShape,
  pill,
  shortTarget,
  shortTool,
} from '../../render/shapes.js';
import { drawSprite, withColors } from '../../render/sprite.js';
import type { Layout, PlacedStation } from '../../scene/layout.js';
import type {
  FlightModel,
  HelperModel,
  LinkModel,
  NoteKind,
  StationModel,
  SummaryModel,
} from '../../scene/model.js';
import type { Frame, Skin } from '../types.js';
import {
  HELPER,
  HELPER_PALETTE,
  OUTLINE,
  PERSON,
  PERSON_BODY,
  PERSON_HEAD,
  personPalette,
  SKIN,
} from './sprites.js';
import { OFFICE_DAY, type OfficeTheme } from './theme.js';

const WIDTH = 320;
const HUD_HEIGHT = 13;
const HEADER = 52;
const CELL = { width: 78, height: 76 };
/** 칸 안 기준점: 책상 그림 왼쪽 위 */
const DX = 0;
const DY = 2;
const HEAD_X = 39;
const BUBBLE_MAX = 66;
const TAG_MAX = 72;
const MAX_HELPERS_SHOWN = 2;
/** 배경 사진 위에 그릴 때 벽·바닥을 얼마나 비치게 할지(사진이 보이도록) */
const PHOTO_WALL_ALPHA = 0.35;
const PHOTO_FLOOR_ALPHA = 0.2;
/** 사진 위 말풍선 아래 1px 그림자 */
const PHOTO_SHADOW = 'rgba(0,0,0,0.35)';

/** 스킨 만들기 옵션. photo: 캔버스 아래에 배경 사진이 깔려 있다(사진 자체는 스킨이 모른다) */
export interface OfficeSkinOptions {
  photo?: boolean;
}
/** 벽의 문(액자와 화분 사이). 화면 밖 상대와의 메시지가 여기로 드나든다 */
const DOOR_ANCHOR = { x: 266, y: 34 };

// ── 공통 그리기 ───────────────────────────────────────

export { fitText, shortTool };

function outlined(
  p: Painter,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  line = OUTLINE,
): void {
  outlinedShape(p, x, y, w, h, fill, line);
}

type BubbleKind = keyof OfficeTheme['bubbles'];

/** 꼬리가 (cx, y+11)을 가리키는 말풍선. 폭은 글자에 맞추되 칸을 넘지 않는다 */
function bubble(
  p: Painter,
  c: OfficeTheme,
  cx: number,
  y: number,
  label: string,
  kind: BubbleKind,
  size = 4.6,
  photo = false,
): void {
  const colors = c.bubbles[kind];
  const style: TextStyle = { size, color: colors.text, weight: 700 };
  const fitted = fitText(p, label, BUBBLE_MAX - 8, style);
  const w = Math.ceil(p.measure(fitted, style)) + 8;
  const bx = Math.round(cx - w / 2);
  if (photo) p.rect(bx + 1, y + 1, w, 10, PHOTO_SHADOW);
  outlined(p, bx, y, w, 10, colors.bg, colors.line);
  p.rect(cx - 1, y + 9, 3, 1, colors.bg);
  p.rect(cx - 1, y + 10, 3, 1, colors.line);
  p.rect(cx, y + 11, 1, 1, colors.line);
  p.text(fitted, bx + w / 2, y + 5.4, style);
}

// ── 방 ────────────────────────────────────────────────

function drawRoom(p: Painter, c: OfficeTheme, layout: Layout, t: number, photo: boolean): void {
  const { width, height } = layout;
  const { wall, decor: d, floor } = c;
  p.rect(0, 0, width, HUD_HEIGHT, c.hud.bg);
  // 벽: 위는 회벽, 아래는 나무 징두리. 사진 위에서는 비치게 그리고 징두리 줄눈은 뺀다
  p.withAlpha(photo ? PHOTO_WALL_ALPHA : 1, () => {
    p.rect(0, 13, width, 22, wall.plaster);
    p.rect(0, 35, width, 11, wall.wainscot);
    if (!photo) for (let x = 6; x < width; x += 20) p.rect(x, 36, 1, 9, wall.wainscotLine);
  });
  p.rect(0, 35, width, 1, wall.wainscotTop);
  p.rect(0, 46, width, 2, wall.baseboard);
  // 창문과 블라인드(밤에는 별)
  outlined(p, 14, 16, 40, 18, d.window, d.windowLine);
  for (let y = 19; y < 33; y += 3) p.rect(15, y, 38, 1, d.blind);
  if (d.stars) {
    const twinkle = Math.floor(t * 1.3) % 3;
    for (const [k, [sx, sy]] of [
      [18, 18],
      [27, 23],
      [40, 19],
      [47, 26],
      [22, 29],
    ].entries()) {
      if (k % 3 !== twinkle) p.rect(sx ?? 0, sy ?? 0, 1, 1, d.stars);
    }
  }
  p.rect(33, 17, 2, 16, d.windowLine);
  // 책장
  outlined(p, 64, 15, 34, 20, d.shelf, d.shelfLine);
  const books = d.books;
  for (let i = 0; i < 9; i += 1) {
    const short = i % 3 === 0 ? 1 : 0;
    p.rect(67 + i * 3, 18 + short, 2, 7 - short, books[i % books.length] ?? d.shelfLine);
  }
  p.rect(65, 25, 32, 1, d.shelfLine);
  for (let i = 0; i < 6; i += 1)
    p.rect(67 + i * 4, 28, 3, 6, books[(i + 3) % books.length] ?? d.shelfLine);
  // 화이트보드와 포스트잇
  outlined(p, 116, 15, 66, 20, d.board, d.boardLine);
  p.rect(121, 20, 24, 2, d.boardInk);
  p.rect(121, 25, 34, 2, d.boardLine);
  p.rect(121, 30, 18, 2, d.boardLine);
  p.rect(162, 18, 7, 6, d.stickies[0]);
  p.rect(171, 19, 7, 6, d.stickies[1]);
  p.rect(165, 26, 7, 6, d.stickies[2]);
  // 시계(초침이 돈다)
  outlined(p, 196, 17, 13, 13, d.clockFace, d.clockLine);
  const a = t * 0.8;
  p.rect(202, 19, 1, 4, d.clockHand);
  p.rect(202 + Math.round(Math.cos(a) * 4), 23 + Math.round(Math.sin(a) * 4), 1, 1, d.clockSecond);
  // 액자
  outlined(p, 222, 18, 18, 13, d.picture, d.pictureLine);
  p.rect(226, 25, 10, 4, d.pictureHill);
  p.rect(229, 21, 3, 3, d.pictureSun);
  // 문: 화면에 없는 상대와의 메시지가 드나든다(DOOR_ANCHOR)
  outlined(p, 255, 15, 22, 32, d.door, d.doorLine);
  p.rect(258, 18, 7, 11, d.doorPanel);
  p.rect(267, 18, 7, 11, d.doorPanel);
  p.rect(258, 32, 7, 11, d.doorPanel);
  p.rect(267, 32, 7, 11, d.doorPanel);
  p.rect(272, 30, 2, 2, d.doorKnob);
  // 큰 화분
  p.rect(296, 30, 14, 16, d.pot);
  p.rect(296, 30, 14, 2, d.potRim);
  p.rect(292, 14, 7, 16, d.leafDark);
  p.rect(299, 10, 7, 20, d.leafLight);
  p.rect(305, 16, 7, 14, d.leafDark);
  // 나무 바닥. 사진 위에서는 비치게 칠하고 무늬(줄눈)는 지운다
  if (photo) {
    p.withAlpha(PHOTO_FLOOR_ALPHA, () => p.rect(0, 48, width, height - 48, floor.plankA));
    return;
  }
  for (let y = 48; y < height; y += 6) {
    const row = (y - 48) / 6;
    p.rect(0, y, width, Math.min(6, height - y), row % 2 ? floor.plankA : floor.plankB);
    if (y + 5 < height) p.rect(0, y + 5, width, 1, floor.seam);
    for (let x = (row % 3) * 23; x < width; x += 70)
      p.rect(x, y, 1, Math.min(5, height - y), floor.seam);
  }
}

// ── 책상 ──────────────────────────────────────────────

function drawPerson(
  p: Painter,
  c: OfficeTheme,
  s: StationModel,
  cx: number,
  cy: number,
  t: number,
): void {
  const palette = personPalette(s.id);
  if (s.status === 'idle') {
    drawSprite(p, PERSON_BODY, cx, cy + 8, palette);
    drawSprite(p, PERSON_HEAD, cx, cy + 3, palette);
    p.rect(cx + 3, cy + 7, 2, 1, c.person.eye);
    p.rect(cx + 7, cy + 7, 2, 1, c.person.eye);
    return;
  }
  drawSprite(p, PERSON, cx, cy, s.status === 'failed' ? withColors(palette, { M: SKIN }) : palette);
  if (s.status === 'failed') p.rect(cx + 4, cy + 6, 4, 1, c.person.frown);
  if (s.status === 'done') {
    const up = Math.floor(t * 2) % 2;
    const shirt = palette['B'] ?? '#3b6fd8';
    for (const ax of [cx - 2, cx + 11]) {
      p.rect(ax, cy - 2 - up, 3, 10, OUTLINE);
      p.rect(ax + 1, cy - 1 - up, 1, 9, shirt);
      p.rect(ax + (ax < cx ? 1 : 0), cy - 3 - up, 2, 2, SKIN);
    }
  }
}

function drawDesk(
  p: Painter,
  c: OfficeTheme,
  s: StationModel,
  x: number,
  y: number,
  t: number,
): void {
  const k0 = c.desk;
  const cx = x + 33;
  const cy = y + 15;
  p.rect(x + 11, y + 45, 58, 3, k0.shadow);
  outlined(p, x + 10, y + 28, 58, 18, k0.front);
  p.rect(x + 11, y + 29, 56, 4, k0.top);
  p.rect(x + 11, y + 29, 56, 1, k0.highlight);
  p.rect(x + 15, y + 36, 16, 6, k0.drawer);
  p.rect(x + 22, y + 38, 3, 1, k0.handle);
  // 손: 작업 중이면 번갈아 타이핑
  if (
    s.status === 'working' ||
    s.status === 'needs_input' ||
    s.status === 'failed' ||
    s.status === 'stale'
  ) {
    const typing = s.status === 'working';
    const k = typing ? Math.floor(t * 7) % 2 : 0;
    p.rect(cx + 1, cy + 13 - k, 3, 2, SKIN);
    p.rect(cx + 8, cy + 13 - (typing ? 1 - k : 0), 3, 2, SKIN);
  }
  // 노트북(뒷면). 정상 퇴근만 닫고, 사라진 세션은 켜 둔 채로 둔다
  if (s.status === 'ended' && !s.vanished) {
    p.rect(x + 46, y + 26, 15, 2, k0.laptopClosed);
  } else {
    outlined(p, x + 46, y + 17, 16, 12, k0.laptop, k0.laptopLine);
    p.rect(x + 53, y + 22, 2, 2, s.status === 'failed' ? k0.screenDotFailed : k0.screenDot);
    if (s.status === 'working') {
      const glow = ((Math.sin(t * 4) + 1) / 2) * 0.5 + 0.3;
      p.rect(x + 45, y + 18, 1, 10, `rgba(${k0.glowRgb},${glow.toFixed(2)})`);
    }
  }
  outlined(p, x + 15, y + 22, 6, 7, k0.mug, k0.mugLine);
  p.rect(x + 21, y + 24, 1, 2, k0.mugLine);
}

function drawSpeech(
  p: Painter,
  c: OfficeTheme,
  s: StationModel,
  x: number,
  y: number,
  frame: Frame,
  photo: boolean,
): void {
  const { t } = frame;
  const head = x + HEAD_X;
  const office = tr().office;
  switch (s.status) {
    case 'working': {
      const label = shortTool(s.tool);
      if (label) bubble(p, c, head, y + 1, label, 'plain', undefined, photo);
      break;
    }
    case 'needs_input': {
      const what = shortTarget(s.tool);
      const label = `! ${what ? office.approve(what) : office.needsYou}`;
      bubble(p, c, head, y + 1 + Math.round(Math.sin(t * 6)), label, 'alert', undefined, photo);
      break;
    }
    case 'failed':
      bubble(
        p,
        c,
        head,
        y + 1,
        `✕ ${s.error ?? tr().activity.unknown}`,
        'failed',
        undefined,
        photo,
      );
      break;
    case 'done':
      bubble(p, c, head + 16, y + 1, '✓', 'done', 6, photo);
      break;
    case 'stale':
      bubble(p, c, head, y + 2, '?', 'unknown', 6, photo);
      break;
    case 'idle': {
      const z = (t * 0.7) % 1;
      const zx = head + 10 + z * 4;
      const zy = y + 12 - z * 9;
      if (photo) {
        p.text('z', zx + 0.5, zy + 0.5, {
          size: 5 + z * 2,
          color: `rgba(${c.effects.haloRgb},${(0.8 * (1 - z)).toFixed(2)})`,
          weight: 800,
        });
      }
      p.text('z', zx, zy, {
        size: 5 + z * 2,
        color: `rgba(${c.effects.zRgb},${(1 - z).toFixed(2)})`,
        weight: 800,
      });
      break;
    }
    case 'ended': {
      const sign = s.vanished ? c.signs.away : c.signs.off;
      const label = s.vanished ? office.away : office.leftForTheDay;
      outlined(p, x + 26, y + 17, 26, 9, sign.bg, sign.line);
      p.text(
        fitText(p, label, 22, { size: 4.6, color: sign.text, weight: 700 }),
        x + 39,
        y + 21.6,
        {
          size: 4.6,
          color: sign.text,
          weight: 700,
        },
      );
      break;
    }
  }
  if (s.status === 'failed') {
    for (let k = 0; k < 3; k += 1) {
      const q = (t * 0.7 + k / 3) % 1;
      p.rect(
        x + 56 + Math.sin(q * 6 + k) * 2,
        y + 16 - q * 6,
        2,
        2,
        `rgba(${c.effects.smokeRgb},${(0.7 * (1 - q)).toFixed(2)})`,
      );
    }
  }
  if (s.lookAroundUntil !== null && s.lookAroundUntil > frame.now) {
    // ListAgents: 돋보기로 둘러보기
    const swing = Math.round(Math.sin(t * 10) * 3);
    p.rect(x + 22 + swing, y + 14, 5, 5, OUTLINE);
    p.rect(x + 23 + swing, y + 15, 3, 3, c.effects.lens);
    p.rect(x + 27 + swing, y + 19, 2, 2, OUTLINE);
  }
}

/** 답해야 할 쪽지 수(답 대기 + 도착 전). 답할 수 없는 쪽지는 세지 않는다 */
export function actionableNotes(s: StationModel): number {
  return s.notes.filter((n) => n.kind !== 'cannot_reply').length;
}

/** 쪽지 더미: 위에서부터 최근 3장. 도착 전은 접힌 흰 쪽지, 답할 수 없음은 바랜 쪽지 */
function drawNotes(p: Painter, c: OfficeTheme, s: StationModel, x: number, y: number): void {
  if (s.notes.length === 0) return;
  const top = s.notes.slice(-3);
  top.forEach((note, k) => {
    const colors: { fill: string; line: string } = c.notes[note.kind satisfies NoteKind];
    outlined(p, x + 22 + k, y + 24 - k * 2, 9, 4, colors.fill, colors.line);
    if (note.kind === 'undelivered') p.rect(x + 28 + k, y + 25 - k * 2, 2, 2, colors.line);
  });
  const count = actionableNotes(s);
  if (count === 0) return;
  const label = count > 99 ? '99+' : String(count);
  const style: TextStyle = { size: 5, color: c.badge.text, weight: 800 };
  const w = Math.max(7, Math.ceil(p.measure(label, style)) + 3);
  // 배지는 더미 왼쪽 위(얼굴을 가리지 않게)
  pill(p, x + 18, y + 14, w, 7, c.badge.bg);
  p.text(label, x + 18 + w / 2, y + 17.6, style);
}

/** 연결선 색(주간): 내 답을 기다림(in)은 빨강, 상대 답을 기다림(out)은 파랑 */
export const LINK_COLORS = OFFICE_DAY.links;

/** 흐르는 점선과 받는 쪽 끝의 점 */
function drawLink(
  p: Painter,
  c: OfficeTheme,
  from: { x: number; y: number },
  to: { x: number; y: number },
  direction: LinkModel['direction'],
  frame: Frame,
): void {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return;
  const color = c.links[direction];
  const step = 5;
  const offset = (frame.t * 10) % step;
  for (let d = offset; d < length - 3; d += step) {
    p.rect(
      Math.round(from.x + (dx * d) / length) - 1,
      Math.round(from.y + (dy * d) / length) - 1,
      2,
      2,
      color,
    );
  }
  outlined(p, Math.round(to.x) - 3, Math.round(to.y) - 3, 6, 6, c.links.end, color);
}

function drawTag(p: Painter, c: OfficeTheme, s: StationModel, x: number, y: number): void {
  const style: TextStyle = { size: 5, color: c.tag.text, weight: 700 };
  const wait =
    s.status === 'needs_input' && s.waitedMs >= 60_000 ? ` · ${formatDuration(s.waitedMs)}` : '';
  const waitWidth = wait ? p.measure(wait, style) : 0;
  const label = fitText(p, s.name, TAG_MAX - 12 - waitWidth, style) + wait;
  const w = Math.ceil(p.measure(label, style)) + 12;
  const tx = Math.round(x + HEAD_X - w / 2);
  pill(p, tx, y + 50, w, 10, s.status === 'needs_input' ? c.tag.alert : c.tag.bg);
  pill(p, tx + 3, y + 53, 4, 4, c.statusDot[s.status]);
  p.text(label, tx + 8 + (w - 9) / 2, y + 55.3, style);
}

function drawStation(
  p: Painter,
  c: OfficeTheme,
  placed: PlacedStation,
  frame: Frame,
  photo: boolean,
): void {
  const s = placed.station;
  const x = placed.rect.x + DX;
  const y = placed.rect.y + DY;
  const rug =
    s.status === 'needs_input' || s.status === 'failed' || s.status === 'done'
      ? c.rugs[s.status]
      : null;
  if (c.desk.lamp && s.status !== 'ended') {
    // 밤: 사람이 있는 책상만 스탠드 불빛(가운데가 더 밝게 두 겹)
    p.rect(x + 6, y + 12, 66, 40, c.desk.lamp);
    p.rect(x + 14, y + 16, 50, 32, c.desk.lamp);
  }
  if (rug) {
    const pulse = s.status === 'needs_input' ? 0.55 + ((Math.sin(frame.t * 4) + 1) / 2) * 0.3 : 1;
    p.withAlpha(pulse, () => outlined(p, x + 4, y + 10, 70, 46, rug.fill, rug.line));
  }
  const fade = s.status === 'stale' ? 0.5 : s.status === 'ended' ? 0.55 : 1;
  p.withAlpha(fade, () => {
    outlined(p, x + 30, y + 13, 18, 16, c.desk.chair, c.desk.chairLine);
    if (s.status !== 'ended') drawPerson(p, c, s, x + 33, y + 15, frame.t);
    drawDesk(p, c, s, x, y, frame.t);
  });
  drawSpeech(p, c, s, x, y, frame, photo);
  drawNotes(p, c, s, x, y);
  drawTag(p, c, s, x, y);
}

function drawHelper(
  p: Painter,
  c: OfficeTheme,
  helper: HelperModel,
  index: number,
  placed: PlacedStation,
  frame: Frame,
): void {
  const x = placed.rect.x + DX;
  const y = placed.rect.y + DY;
  if (index >= MAX_HELPERS_SHOWN) {
    if (index === MAX_HELPERS_SHOWN) {
      const more = placed.station.helpers.length - MAX_HELPERS_SHOWN;
      p.text(`+${more}`, x + 70, y + 26, { size: 4.6, color: c.person.countText, weight: 800 });
    }
    return;
  }
  // 첫 보조는 책상 오른쪽, 둘째는 왼쪽에 선다
  const hx = index === 0 ? x + 68 : x + 2;
  const hy = y + 32 + (Math.floor(frame.t * 3 + index) % 2);
  p.rect(hx, y + 42, 8, 2, c.desk.shadow);
  drawSprite(p, HELPER, hx, hy, HELPER_PALETTE);
  if (helper.needsInput) {
    p.text('!', hx + 4, hy - 3, { size: 6, color: c.person.helperAlert, weight: 800 });
  }
}

// ── 메시지·요약 ───────────────────────────────────────

function drawMessage(
  p: Painter,
  c: OfficeTheme,
  flight: FlightModel,
  from: { x: number; y: number },
  to: { x: number; y: number },
  progress: number,
): void {
  const x = from.x + (to.x - from.x) * progress;
  let y = from.y + (to.y - from.y) * progress - Math.sin(Math.PI * progress) * 30;
  let paper = flight.kind === 'reply' ? c.envelope.reply : c.envelope.paper;
  if (flight.failed && progress > 0.6) {
    // 전송 실패: 빨갛게 변해 떨어진다
    paper = c.envelope.failed;
    y += (progress - 0.6) * 40;
  }
  p.rect(x + 1, y + 8, 8, 1, c.envelope.shadow);
  outlined(p, x - 1, y - 1, 11, 8, paper);
  const line = c.envelope.line;
  p.rect(x + 1, y + 1, 1, 1, line);
  p.rect(x + 2, y + 2, 1, 1, line);
  p.rect(x + 3, y + 3, 3, 1, line);
  p.rect(x + 6, y + 2, 1, 1, line);
  p.rect(x + 7, y + 1, 1, 1, line);
}

const HUD_ORDER: readonly SessionStatus[] = [
  'needs_input',
  'working',
  'failed',
  'done',
  'idle',
  'stale',
  'ended',
];

export interface HudItem {
  status: SessionStatus;
  label: string;
}

/** HUD에 보일 상태 칩: 주의가 필요한 순서, 0인 상태는 뺀다 */
export function hudItems(summary: SummaryModel): HudItem[] {
  return HUD_ORDER.filter((status) => summary.counts[status] > 0).map((status) => ({
    status,
    label: `${tr().status[status]} ${summary.counts[status]}`,
  }));
}

function drawSummary(
  p: Painter,
  c: OfficeTheme,
  summary: SummaryModel,
  layout: Layout,
  frame: Frame,
  photo: boolean,
): void {
  const style: TextStyle = { size: 4.6, color: c.hud.text, weight: 700 };
  const liveRight = layout.width - 4;
  const live = tr().office.live;
  const liveWidth = p.measure(live, { ...style, weight: 600 });
  let x = 4;
  for (const item of hudItems(summary)) {
    const alert = item.status === 'needs_input';
    const w = Math.ceil(p.measure(item.label, style)) + 10;
    if (x + w > liveRight - liveWidth - 10) break;
    pill(p, x, 3, w, 8, alert ? c.hud.chipAlert : c.hud.chip);
    p.rect(x + 3, 6, 2, 2, c.statusDot[item.status]);
    p.text(item.label, x + 6 + (w - 7) / 2, 7.2, {
      ...style,
      color: alert ? c.hud.textAlert : c.hud.text,
    });
    x += w + 3;
  }
  if (summary.hidden > 0) {
    const label = tr().office.hidden(summary.hidden);
    const w = Math.ceil(p.measure(label, style)) + 6;
    if (x + w <= liveRight - liveWidth - 10) {
      pill(p, x, 3, w, 8, c.hud.bg);
      p.text(label, x + w / 2, 7.2, { ...style, color: c.hud.muted, weight: 600 });
    }
  }
  const blink = Math.floor(frame.t * 1.5) % 2;
  p.rect(liveRight - liveWidth - 5, 6, 2, 2, blink ? c.hud.liveOn : c.hud.liveOff);
  p.text(live, liveRight, 7.2, { ...style, color: c.hud.muted, weight: 600, align: 'right' });

  const emptyText =
    summary.total === 0
      ? tr().office.empty
      : summary.hidden === summary.total
        ? tr().office.allHidden
        : null;
  if (emptyText) {
    const cy = layout.floor.y + layout.floor.height / 2;
    const emptyStyle: TextStyle = { size: 6, color: c.floor.emptyText, weight: 700 };
    if (photo) {
      // 사진 위에서는 HUD와 같은 판 위에 쓴다(사진 색에 묻히지 않게)
      const w = Math.ceil(p.measure(emptyText, emptyStyle)) + 12;
      pill(p, layout.width / 2 - w / 2, cy - 6, w, 12, c.hud.bg);
      p.text(emptyText, layout.width / 2, cy, { ...emptyStyle, color: c.hud.text });
    } else {
      p.text(emptyText, layout.width / 2, cy, emptyStyle);
    }
  }
}

/** 테마를 받아 오피스 스킨을 만든다. 테마를 바꾸면 스킨 객체만 바꿔 끼운다(장면 모델은 그대로) */
export function createOfficeSkin(c: OfficeTheme, options: OfficeSkinOptions = {}): Skin {
  const photo = options.photo === true;
  return {
    id: 'office',
    label: 'Office',
    geometry: {
      width: WIDTH,
      scale: 4,
      cell: CELL,
      header: HEADER,
      footer: 4,
      margin: 4,
      minRows: 1,
    },
    chips: STATUS_CHIPS,
    messageAnchor: { x: DX + HEAD_X, y: DY + 8 },
    doorAnchor: DOOR_ANCHOR,
    drawBackground: (p, layout, frame) => drawRoom(p, c, layout, frame.t, photo),
    drawStation: (p, placed, frame) => drawStation(p, c, placed, frame, photo),
    drawHelper: (p, helper, index, placed, frame) => drawHelper(p, c, helper, index, placed, frame),
    drawMessage: (p, flight, from, to, progress) => drawMessage(p, c, flight, from, to, progress),
    drawLink: (p, from, to, direction, frame) => drawLink(p, c, from, to, direction, frame),
    drawSummary: (p, summary, layout, frame) => drawSummary(p, c, summary, layout, frame, photo),
  };
}

export const officeSkin: Skin = createOfficeSkin(OFFICE_DAY);
