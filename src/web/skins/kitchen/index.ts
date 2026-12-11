// 주방 스킨 "Black & White Kitchen": 세션 = 조리대와 백 셰프, 서브에이전트 = 흑 보조, 메시지 = 주문 티켓.
// 오피스 스킨과 같은 장면 모델·칸 크기를 쓰고 그림만 다르다(스킨 전환 시 배치·정렬이 그대로).
// 주방은 회색조이고, 색은 상태를 알릴 때만 쓴다(빨강 호출, 초록 완료, 주황 불꽃).
// 좌표는 모두 칸 안 상대 좌표다(테스트로 칸 밖을 넘지 않음을 확인).
import type { SessionStatus, ToolView } from '../../../shared/view.js';
import { formatDuration } from '../../format.js';
import { t as tr } from '../../i18n.js';
import { STATUS_CHIPS } from '../../palette.js';
import type { Painter, TextStyle } from '../../render/painter.js';
import { fitText, outlined, pill, shortTarget } from '../../render/shapes.js';
import { drawSprite } from '../../render/sprite.js';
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
import { CHEF, chefPalette, HELPER } from './sprites.js';
import { KITCHEN_DAY, type KitchenTheme } from './theme.js';

const WIDTH = 320;
const HUD_HEIGHT = 13;
const HEADER = 52;
const CELL = { width: 78, height: 76 };
const DX = 0;
const DY = 2;
const HEAD_X = 39;
const BUBBLE_MAX = 66;
const TAG_MAX = 72;
const MAX_HELPERS_SHOWN = 2;
/** 셰프 스프라이트 왼쪽 위(칸 안) */
const CHEF_X = 33;
const CHEF_Y = 12;
/** 주방 출입문(스윙 도어 창). 화면 밖 상대와의 메시지가 여기로 드나든다 */
const DOOR_ANCHOR = { x: 266, y: 34 };
/** 천장 티켓 레일 아래쪽(장면 y). 옮겨지는 티켓의 윗변이 여기에 걸린다 */
export const RAIL_Y = 20;
/** 전송 실패 티켓이 찢어지는 진행률 */
const TEAR_AT = 0.6;
/** 심사대(벽 앞 작은 테이블) 가운데 x와 접시 최대 수 */
const JUDGE_X = 87;
const MAX_JUDGED_PLATES = 5;

// ── 조리 동사 ─────────────────────────────────────────

type VerbKey = 'shell' | 'edit' | 'read' | 'web' | 'agent' | 'message' | 'plan';

const VERB_OF_TOOL: Readonly<Record<string, VerbKey>> = {
  Bash: 'shell',
  PowerShell: 'shell',
  BashOutput: 'shell',
  KillShell: 'shell',
  Edit: 'edit',
  MultiEdit: 'edit',
  Write: 'edit',
  NotebookEdit: 'edit',
  Read: 'read',
  Grep: 'read',
  Glob: 'read',
  LS: 'read',
  WebFetch: 'web',
  WebSearch: 'web',
  Agent: 'agent',
  Task: 'agent',
  SendMessage: 'message',
  ListAgents: 'message',
  TodoWrite: 'plan',
  EnterPlanMode: 'plan',
  ExitPlanMode: 'plan',
};

/** 도구 이름 → 조리 동사(현재 언어). 모르는 도구(MCP 등)는 "조리 중" */
export function cookingVerb(toolName: string): string {
  const verbs = tr().kitchen.verbs;
  const key = Object.hasOwn(VERB_OF_TOOL, toolName) ? VERB_OF_TOOL[toolName] : undefined;
  return key ? verbs[key] : verbs.cooking;
}

/** 작업 중 말풍선: 대상이 있으면 "동사 · 대상", 없으면 "도구 동사" */
export function cookingLabel(tool: ToolView | null): string {
  if (!tool?.name) return '';
  const verb = cookingVerb(tool.name);
  const target = shortTarget(tool);
  return target && target !== tool.name ? `${verb} · ${target}` : `${tool.name} ${verb}`;
}

// ── 공통 그리기 ───────────────────────────────────────

type BubbleKind = keyof KitchenTheme['bubbles'];

/** 꼬리가 (cx, y+11)을 가리키는 말풍선. 폭은 글자에 맞추되 칸을 넘지 않는다 */
function bubble(
  p: Painter,
  c: KitchenTheme,
  cx: number,
  y: number,
  label: string,
  kind: BubbleKind,
  size = 4.6,
): void {
  const colors = c.bubbles[kind];
  const style: TextStyle = { size, color: colors.text, weight: 700 };
  const fitted = fitText(p, label, BUBBLE_MAX - 8, style);
  const w = Math.ceil(p.measure(fitted, style)) + 8;
  const bx = Math.round(cx - w / 2);
  outlined(p, bx, y, w, 10, colors.bg, colors.line);
  p.rect(cx - 1, y + 9, 3, 1, colors.bg);
  p.rect(cx - 1, y + 10, 3, 1, colors.line);
  p.rect(cx, y + 11, 1, 1, colors.line);
  p.text(fitted, bx + w / 2, y + 5.4, style);
}

// ── 주방 배경 ─────────────────────────────────────────

function drawKitchen(p: Painter, c: KitchenTheme, layout: Layout, t: number): void {
  const { width, height } = layout;
  const { wall, decor: d, floor } = c;
  p.rect(0, 0, width, HUD_HEIGHT, c.hud.bg);
  // 벽: 지하철 타일(줄마다 반 칸 어긋남)
  p.rect(0, 13, width, 33, wall.tile);
  for (let y = 16; y < 46; y += 5) {
    p.rect(0, y, width, 1, wall.grout);
    const offset = ((y - 16) / 5) % 2 ? 5 : 0;
    for (let x = offset; x < width; x += 10) p.rect(x, y - 4, 1, 4, wall.grout);
  }
  // 천장 티켓 레일(메시지 티켓이 여기에 꽂힌다)
  p.rect(0, 17, width, 2, d.rail);
  p.rect(0, 19, width, 1, d.railLine);
  for (let x = 12; x < width; x += 26) p.rect(x, 16, 2, 4, d.railLine);
  // 냄비 선반
  p.rect(12, 34, 50, 2, d.shelf);
  outlined(p, 15, 26, 12, 8, d.pot, d.potLine);
  p.rect(14, 27, 14, 1, d.potLine);
  outlined(p, 31, 28, 10, 6, d.pot, d.potLine);
  outlined(p, 45, 24, 13, 10, d.pot, d.potLine);
  p.rect(44, 25, 15, 1, d.potLine);
  // 후드
  outlined(p, 116, 22, 78, 8, d.hood, d.hoodLine);
  p.rect(110, 29, 90, 3, d.hoodLine);
  for (let x = 124; x < 190; x += 8) p.rect(x, 24, 4, 1, d.hoodLine);
  // 칼 자석 띠
  p.rect(212, 25, 32, 2, d.railLine);
  for (let k = 0; k < 5; k += 1) {
    p.rect(215 + k * 6, 27, 2, 9 - (k % 2) * 2, d.shelf);
    p.rect(215 + k * 6, 26, 2, 1, d.railLine);
  }
  // 스윙 도어(둥근 창): 화면 밖 상대와의 메시지가 드나든다(DOOR_ANCHOR)
  outlined(p, 255, 21, 22, 26, d.door, d.doorLine);
  p.rect(265, 22, 1, 24, d.doorLine);
  outlined(p, 261, 29, 10, 8, d.doorWindow, d.doorLine);
  // 국자·뒤집개 걸이(레일에 매달림, 살짝 흔들림)
  const sway = Math.round(Math.sin(t * 1.2));
  for (const [k, ux] of [292, 300, 308].entries()) {
    p.rect(ux + (k === 1 ? sway : 0), 20, 1, 10, d.railLine);
    p.rect(ux - 1 + (k === 1 ? sway : 0), 30, 3, 3, d.shelf);
  }
  p.rect(0, 45, width, 1, wall.trim);
  p.rect(0, 46, width, 2, wall.baseboard);
  // 바닥: 회색 체커 타일
  for (let y = 48; y < height; y += 8) {
    const row = (y - 48) / 8;
    for (let x = 0; x < width; x += 8) {
      const dark = (row + x / 8) % 2 === 1;
      p.rect(x, y, 8, Math.min(8, height - y), dark ? floor.tileB : floor.tileA);
    }
  }
}

// ── 조리대 ────────────────────────────────────────────

function drawChef(
  p: Painter,
  c: KitchenTheme,
  s: StationModel,
  cx: number,
  cy: number,
  frame: Frame,
): void {
  const { t } = frame;
  const k = c.chef;
  drawSprite(p, CHEF, cx, cy, chefPalette(c));
  if (s.lookAroundUntil !== null && s.lookAroundUntil > frame.now) {
    // ListAgents: 고개 들어 주방을 둘러본다(눈동자가 좌우로)
    const look = Math.sin(t * 10) > 0 ? 1 : -1;
    p.rect(cx + 4, cy + 6, 1, 1, k.skin);
    p.rect(cx + 7, cy + 6, 1, 1, k.skin);
    p.rect(cx + 4 + look, cy + 6, 1, 1, k.eye);
    p.rect(cx + 7 + look, cy + 6, 1, 1, k.eye);
  }
  switch (s.status) {
    case 'idle':
      // 팔짱
      p.rect(cx + 1, cy + 12, 10, 3, k.outline);
      p.rect(cx + 2, cy + 13, 8, 1, k.coatShade);
      break;
    case 'needs_input': {
      // 손 들기(심사 호출)
      const wave = Math.round(Math.sin(t * 6));
      p.rect(cx + 11, cy + 3 + wave, 3, 10, k.outline);
      p.rect(cx + 12, cy + 4 + wave, 1, 8, k.coat);
      p.rect(cx + 11, cy + 1 + wave, 3, 2, k.skin);
      break;
    }
    case 'done': {
      const up = Math.floor(t * 2) % 2;
      for (const ax of [cx - 2, cx + 11]) {
        p.rect(ax, cy + 3 - up, 3, 9, k.outline);
        p.rect(ax + 1, cy + 4 - up, 1, 8, k.coat);
        p.rect(ax, cy + 1 - up, 3, 2, k.skin);
      }
      break;
    }
    case 'failed':
      p.rect(cx + 4, cy + 8, 4, 1, k.outline);
      break;
    default:
      break;
  }
}

/** 접시: 입력을 기다릴수록 김이 줄고, 아주 오래(2시간) 기다리면 식은 회색 접시 */
function drawPlate(
  p: Painter,
  c: KitchenTheme,
  s: StationModel,
  x: number,
  y: number,
  t: number,
): void {
  const e = c.effects;
  if (s.status !== 'needs_input' && s.status !== 'done') return;
  const cold = s.status === 'needs_input' && s.waitLevel === 'very_long';
  outlined(p, x + 12, y + 26, 12, 4, cold ? e.plateCold : e.plate, e.plateRim);
  p.rect(x + 15, y + 26, 6, 1, e.plateRim);
  if (cold) return;
  const puffs = s.status === 'done' ? 3 : Math.max(1, Math.ceil(3 * (1 - s.waitRatio)));
  for (let k = 0; k < puffs; k += 1) {
    const q = (t * 0.8 + k / 3) % 1;
    const alpha = (0.85 * (1 - q)).toFixed(2);
    p.rect(
      x + 14 + k * 3 + Math.round(Math.sin(q * 6 + k)),
      y + 24 - q * 8,
      1,
      2,
      `rgba(${e.steamRgb},${alpha})`,
    );
  }
}

function drawCounter(
  p: Painter,
  c: KitchenTheme,
  s: StationModel,
  x: number,
  y: number,
  t: number,
): void {
  const k0 = c.counter;
  const e = c.effects;
  p.rect(x + 11, y + 45, 58, 3, k0.shadow);
  outlined(p, x + 10, y + 28, 58, 18, k0.front, k0.line);
  p.rect(x + 11, y + 29, 56, 4, k0.top);
  p.rect(x + 11, y + 29, 56, 1, k0.highlight);
  p.rect(x + 15, y + 36, 14, 7, k0.panel);
  p.rect(x + 33, y + 36, 14, 7, k0.panel);
  // 화구와 손잡이(앞판)
  const lit = s.status === 'working' || (s.status === 'ended' && s.vanished);
  p.rect(x + 49, y + 30, 14, 2, lit ? k0.burner : k0.burnerOff);
  p.rect(x + 52, y + 38, 2, 2, k0.line);
  p.rect(x + 58, y + 38, 2, 2, k0.line);
  if (lit) {
    const f = Math.floor(t * 8) % 3;
    for (let i = 0; i < 3; i += 1) {
      const h = 1 + ((i + f) % 3 === 0 ? 1 : 0);
      p.rect(x + 51 + i * 4, y + 30 - h, 2, h, e.flame[(i + f) % 3] ?? e.flame[0]);
    }
  }
  // 팬: 조리 중이면 흔든다, 실패면 탄 팬
  const shake = s.status === 'working' ? Math.floor(t * 6) % 2 : 0;
  const pan = s.status === 'failed' ? k0.panBurnt : k0.pan;
  p.rect(x + 50 + shake, y + 26, 11, 2, pan);
  p.rect(x + 49 + shake, y + 25, 1, 2, pan);
  p.rect(x + 61 + shake, y + 25, 1, 2, pan);
  p.rect(x + 62 + shake, y + 25, 5, 1, pan);
  // 셰프 손: 작업 중이면 한 손이 팬 쪽으로 오간다
  if (s.status !== 'ended' && s.status !== 'idle') {
    const reach = s.status === 'working' ? Math.floor(t * 6) % 2 : 0;
    p.rect(x + 34, y + 27, 3, 2, c.chef.skin);
    if (s.status !== 'needs_input') p.rect(x + 42 + reach * 3, y + 27, 3, 2, c.chef.skin);
  }
  // 벨: 입력이 필요하면 빨갛게 깜빡인다
  const ringing = s.status === 'needs_input' && Math.floor(t * 4) % 2 === 0;
  const bell = ringing ? e.bellAlert : e.bell;
  p.rect(x + 27, y + 25, 3, 1, k0.line);
  p.rect(x + 26, y + 26, 5, 2, bell);
  p.rect(x + 25, y + 28, 7, 1, k0.line);
  if (ringing) {
    p.rect(x + 24, y + 23, 1, 2, e.bellAlert);
    p.rect(x + 32, y + 23, 1, 2, e.bellAlert);
  }
  drawPlate(p, c, s, x, y, t);
  // 퇴근: 앞치마를 벗어 조리대에 걸어 둔다(사라진 세션은 셰프가 그냥 없다)
  if (s.status === 'ended' && !s.vanished) {
    outlined(p, x + 36, y + 30, 9, 11, c.chef.apron, c.chef.outline);
    p.rect(x + 37, y + 29, 7, 1, c.chef.outline);
  }
}

function drawSpeech(
  p: Painter,
  c: KitchenTheme,
  s: StationModel,
  x: number,
  y: number,
  frame: Frame,
): void {
  const { t } = frame;
  const head = x + HEAD_X;
  const kitchen = tr().kitchen;
  switch (s.status) {
    case 'working': {
      const label = cookingLabel(s.tool);
      if (label) bubble(p, c, head, y + 1, label, 'plain');
      break;
    }
    case 'needs_input': {
      const what = shortTarget(s.tool);
      const label = `! ${what ? tr().office.approve(what) : kitchen.callJudge}`;
      bubble(p, c, head, y + 1 + Math.round(Math.sin(t * 6)), label, 'alert');
      break;
    }
    case 'failed':
      bubble(p, c, head, y + 1, `✕ ${s.error ?? tr().activity.unknown}`, 'failed');
      break;
    case 'done':
      bubble(p, c, head + 16, y + 1, '✓', 'done', 6);
      break;
    case 'stale':
      bubble(p, c, head, y + 2, '?', 'unknown', 6);
      break;
    case 'idle': {
      const z = (t * 0.7) % 1;
      p.text('z', head + 10 + z * 4, y + 12 - z * 9, {
        size: 5 + z * 2,
        color: `rgba(${c.effects.zRgb},${(1 - z).toFixed(2)})`,
        weight: 800,
      });
      break;
    }
    case 'ended': {
      const sign = s.vanished ? c.signs.away : c.signs.off;
      const label = s.vanished ? kitchen.away : kitchen.offShift;
      const style: TextStyle = { size: 4.6, color: sign.text, weight: 700 };
      outlined(p, x + 26, y + 14, 26, 9, sign.bg, sign.line);
      p.text(fitText(p, label, 22, style), x + 39, y + 18.6, style);
      break;
    }
  }
  if (s.status === 'failed') {
    // 탄 팬에서 오르는 연기
    for (let k = 0; k < 4; k += 1) {
      const q = (t * 0.7 + k / 4) % 1;
      p.rect(
        x + 53 + k * 2 + Math.sin(q * 6 + k) * 2,
        y + 22 - q * 10,
        2,
        2,
        `rgba(${c.effects.smokeRgb},${(0.75 * (1 - q)).toFixed(2)})`,
      );
    }
  }
}

function drawTag(p: Painter, c: KitchenTheme, s: StationModel, x: number, y: number): void {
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

function drawStation(p: Painter, c: KitchenTheme, placed: PlacedStation, frame: Frame): void {
  const s = placed.station;
  const x = placed.rect.x + DX;
  const y = placed.rect.y + DY;
  if (c.counter.light && s.status !== 'ended') {
    p.rect(x + 6, y + 12, 66, 40, c.counter.light);
    p.rect(x + 14, y + 16, 50, 32, c.counter.light);
  }
  const mat =
    s.status === 'needs_input' || s.status === 'failed' || s.status === 'done'
      ? c.mats[s.status]
      : null;
  if (mat) {
    const pulse = s.status === 'needs_input' ? 0.55 + ((Math.sin(frame.t * 4) + 1) / 2) * 0.3 : 1;
    p.withAlpha(pulse, () => outlined(p, x + 4, y + 10, 70, 46, mat.fill, mat.line));
  }
  const fade = s.status === 'stale' ? 0.5 : s.status === 'ended' ? 0.6 : 1;
  p.withAlpha(fade, () => {
    if (s.status !== 'ended') drawChef(p, c, s, x + CHEF_X, y + CHEF_Y, frame);
    drawCounter(p, c, s, x, y, frame.t);
  });
  drawPinned(p, c, s, x, y);
  drawSpeech(p, c, s, x, y, frame);
  drawTag(p, c, s, x, y);
}

function drawHelper(
  p: Painter,
  c: KitchenTheme,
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
      p.text(`+${more}`, x + 70, y + 26, { size: 4.6, color: c.chef.countText, weight: 800 });
    }
    return;
  }
  // 첫 보조는 조리대 오른쪽, 둘째는 왼쪽에 선다. 손질하듯 위아래로 움직인다
  const hx = index === 0 ? x + 68 : x + 2;
  const hy = y + 32 + (Math.floor(frame.t * 3 + index) % 2);
  p.rect(hx, y + 43, 8, 2, c.counter.shadow);
  drawSprite(p, HELPER, hx, hy, chefPalette(c));
  if (helper.needsInput) {
    p.text('!', hx + 4, hy - 3, { size: 6, color: c.chef.helperAlert, weight: 800 });
  }
}

// ── 메시지·요약 ───────────────────────────────────────

/** 답해야 할 티켓 수(답 대기 + 도착 전). 답할 수 없는 티켓은 세지 않는다 */
function actionableTickets(s: StationModel): number {
  return s.notes.filter((n) => n.kind !== 'cannot_reply').length;
}

/**
 * 받은 티켓: 조리대 왼쪽 위 작은 레일에 최근 3장까지 꽂는다.
 * 도착 전은 접힌 티켓(아랫부분이 없음), 답할 수 없음은 바랜 티켓. 배지는 답해야 할 수
 */
function drawPinned(p: Painter, c: KitchenTheme, s: StationModel, x: number, y: number): void {
  if (s.notes.length === 0) return;
  p.rect(x + 10, y + 16, 15, 1, c.decor.railLine);
  s.notes.slice(-3).forEach((note, k) => {
    const colors = c.tickets[note.kind satisfies NoteKind];
    const tx = x + 11 + k * 4;
    const h = note.kind === 'undelivered' ? 5 : 8;
    outlined(p, tx, y + 17, 6, h, colors.fill, colors.line);
    p.rect(tx + 2, y + 16, 2, 1, colors.line);
    if (h > 5) p.rect(tx + 1, y + 20, 4, 1, colors.line);
  });
  const count = actionableTickets(s);
  if (count === 0) return;
  const label = count > 99 ? '99+' : String(count);
  const style: TextStyle = { size: 5, color: c.badge.text, weight: 800 };
  const w = Math.max(7, Math.ceil(p.measure(label, style)) + 3);
  pill(p, x + 4, y + 13, w, 7, c.badge.bg);
  p.text(label, x + 4 + w / 2, y + 16.6, style);
}

/**
 * 레일 경로: 출발점에서 레일 높이로 올라가 가로로 미끄러진 뒤 도착점으로 내려온다.
 * 진행률(0~1)을 경로 길이에 고르게 나눠 티켓 위치(윗변 가운데)를 돌려준다
 */
export function railPoint(
  from: { x: number; y: number },
  to: { x: number; y: number },
  progress: number,
): { x: number; y: number } {
  const up = Math.abs(from.y - RAIL_Y);
  const across = Math.abs(to.x - from.x);
  const down = Math.abs(to.y - RAIL_Y);
  const total = up + across + down;
  const q = Math.min(1, Math.max(0, progress));
  if (total === 0 || q === 1) return { x: to.x, y: to.y };
  let d = q * total;
  if (d < up) return { x: from.x, y: from.y + (RAIL_Y - from.y) * (d / up) };
  d -= up;
  if (d < across) return { x: from.x + (to.x - from.x) * (d / across), y: RAIL_Y };
  d -= across;
  return { x: to.x, y: RAIL_Y + (to.y - RAIL_Y) * (down === 0 ? 1 : d / down) };
}

function drawTicket(
  p: Painter,
  c: KitchenTheme,
  x: number,
  y: number,
  paper: string,
  reply: boolean,
): void {
  p.rect(x + 1, y + 9, 7, 1, c.ticket.shadow);
  outlined(p, x, y, 8, 9, paper, c.ticket.line);
  p.rect(x + 3, y - 1, 2, 1, c.ticket.line);
  if (reply) {
    // 답장: 되돌아가는 화살표 표시
    p.rect(x + 2, y + 4, 4, 1, c.ticket.line);
    p.rect(x + 2, y + 3, 1, 3, c.ticket.line);
  } else {
    p.rect(x + 2, y + 3, 4, 1, c.ticket.line);
    p.rect(x + 2, y + 5, 3, 1, c.ticket.line);
  }
}

/** 찢어진 티켓: 두 조각이 벌어지며 떨어진다(fall 0~1) */
function drawTornTicket(p: Painter, c: KitchenTheme, x: number, y: number, fall: number): void {
  const paper = c.ticket.failed;
  const gap = Math.round(fall * 4);
  const drop = Math.round(fall * 14);
  p.withAlpha(1 - fall * 0.6, () => {
    outlined(p, x - gap, y + drop, 4, 9, paper, c.ticket.line);
    p.rect(x + 3 - gap, y + drop + 2, 1, 2, paper);
    outlined(p, x + 4 + gap, y + drop + Math.round(fall * 3), 4, 9, paper, c.ticket.line);
    p.rect(x + 4 + gap, y + drop + Math.round(fall * 3) + 5, 1, 2, paper);
  });
}

function drawMessage(
  p: Painter,
  c: KitchenTheme,
  flight: FlightModel,
  from: { x: number; y: number },
  to: { x: number; y: number },
  progress: number,
): void {
  if (flight.failed && progress > TEAR_AT) {
    const at = railPoint(from, to, TEAR_AT);
    const fall = (progress - TEAR_AT) / (1 - TEAR_AT);
    drawTornTicket(p, c, Math.round(at.x - 4), Math.round(at.y), fall);
    return;
  }
  const at = railPoint(from, to, progress);
  const reply = flight.kind === 'reply';
  drawTicket(
    p,
    c,
    Math.round(at.x - 4),
    Math.round(at.y),
    reply ? c.ticket.reply : c.ticket.paper,
    reply,
  );
}

function drawLink(
  p: Painter,
  c: KitchenTheme,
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

const BOARD_ORDER: readonly SessionStatus[] = [
  'needs_input',
  'working',
  'failed',
  'done',
  'idle',
  'stale',
  'ended',
];

/** 입구 보드 항목: 주방 말로, 주의가 필요한 순서, 0인 상태는 뺀다 */
export function boardItems(summary: SummaryModel): { status: SessionStatus; label: string }[] {
  return BOARD_ORDER.filter((status) => summary.counts[status] > 0).map((status) => ({
    status,
    label: `${tr().kitchen.board[status]} ${summary.counts[status]}`,
  }));
}

/**
 * 심사대: 오늘 완료한 접시를 테이블에 쌓고(최대 5개) 앞판에 수를 적는다.
 * 레일 티켓(y 20~29)을 가리지 않도록 모두 레일 아래에 그린다
 */
function drawJudge(p: Painter, c: KitchenTheme, doneToday: number): void {
  p.rect(JUDGE_X - 17, 38, 34, 2, c.decor.shelf);
  const plates = Math.min(doneToday, MAX_JUDGED_PLATES);
  for (let k = 0; k < plates; k += 1) {
    p.rect(JUDGE_X - 5, 36 - k * 2, 10, 1, c.effects.plate);
    p.rect(JUDGE_X - 4, 37 - k * 2, 8, 1, c.effects.plateRim);
  }
  const style: TextStyle = { size: 4.6, color: c.tag.text, weight: 700 };
  const label = tr().kitchen.judged(doneToday);
  const w = Math.ceil(p.measure(label, style)) + 8;
  pill(p, Math.round(JUDGE_X - w / 2), 40, w, 8, c.tag.bg);
  p.text(label, JUDGE_X, 44.2, style);
}

function drawSummary(
  p: Painter,
  c: KitchenTheme,
  summary: SummaryModel,
  layout: Layout,
  frame: Frame,
): void {
  drawJudge(p, c, summary.doneToday);
  const style: TextStyle = { size: 4.6, color: c.hud.text, weight: 700 };
  const liveRight = layout.width - 4;
  const live = tr().office.live;
  const liveWidth = p.measure(live, { ...style, weight: 600 });
  let x = 4;
  for (const item of boardItems(summary)) {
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
      ? tr().kitchen.empty
      : summary.hidden === summary.total
        ? tr().office.allHidden
        : null;
  if (emptyText) {
    const floorY = layout.floor.y + layout.floor.height / 2;
    const ew = Math.ceil(p.measure(emptyText, { size: 6, color: c.floor.emptyText, weight: 700 }));
    // 체커 타일 위 글자가 읽히도록 바탕 띠를 깐다
    pill(
      p,
      Math.round(layout.width / 2 - ew / 2 - 4),
      Math.round(floorY - 5),
      ew + 8,
      10,
      c.floor.tileA,
    );
    p.text(emptyText, layout.width / 2, floorY, {
      size: 6,
      color: c.floor.emptyText,
      weight: 700,
    });
  }
}

/** 테마를 받아 주방 스킨을 만든다(주간 = 밝은 회색조, 야간 = 어두운 회색조) */
export function createKitchenSkin(c: KitchenTheme): Skin {
  return {
    id: 'kitchen',
    label: 'Black & White Kitchen',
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
    messageAnchor: { x: DX + HEAD_X, y: DY + 14 },
    doorAnchor: DOOR_ANCHOR,
    drawBackground: (p, layout, frame) => drawKitchen(p, c, layout, frame.t),
    drawStation: (p, placed, frame) => drawStation(p, c, placed, frame),
    drawHelper: (p, helper, index, placed, frame) => drawHelper(p, c, helper, index, placed, frame),
    drawMessage: (p, flight, from, to, progress) => drawMessage(p, c, flight, from, to, progress),
    drawLink: (p, from, to, direction, frame) => drawLink(p, c, from, to, direction, frame),
    drawSummary: (p, summary, layout, frame) => drawSummary(p, c, summary, layout, frame),
  };
}

export const kitchenSkin: Skin = createKitchenSkin(KITCHEN_DAY);
