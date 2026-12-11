// 주방 스킨 색. 원칙: 주방 전체는 회색조, 색은 상태를 알릴 때만(빨강 = 내 입력 필요, 초록 = 완료,
// 주황 = 조리 중 불꽃). 주간은 밝은 회색조, 야간은 어두운 회색조.
// 글자가 올라가는 조합은 textPairs()로 모아 명도 대비 4.5:1 이상을 테스트한다.
import type { ThemeId } from '../../theme.js';

interface FillLine {
  fill: string;
  line: string;
}

interface Bubble {
  text: string;
  line: string;
  bg: string;
}

export interface KitchenTheme {
  readonly id: ThemeId;
  readonly hud: {
    bg: string;
    chip: string;
    chipAlert: string;
    text: string;
    textAlert: string;
    muted: string;
    liveOn: string;
    liveOff: string;
  };
  readonly wall: { tile: string; grout: string; trim: string; baseboard: string };
  readonly decor: {
    rail: string;
    railLine: string;
    shelf: string;
    pot: string;
    potLine: string;
    hood: string;
    hoodLine: string;
    door: string;
    doorLine: string;
    doorWindow: string;
  };
  readonly floor: { tileA: string; tileB: string; emptyText: string };
  readonly counter: {
    top: string;
    highlight: string;
    front: string;
    panel: string;
    line: string;
    shadow: string;
    burner: string;
    burnerOff: string;
    pan: string;
    panBurnt: string;
    /** 밤: 사람이 있는 조리대 위 조명. 낮에는 null */
    light: string | null;
  };
  readonly chef: {
    outline: string;
    coat: string;
    coatShade: string;
    skin: string;
    eye: string;
    mouth: string;
    apron: string;
    countText: string;
    helperAlert: string;
  };
  readonly effects: {
    flame: readonly [string, string, string];
    smokeRgb: string;
    steamRgb: string;
    zRgb: string;
    bell: string;
    bellAlert: string;
    plate: string;
    plateRim: string;
    plateCold: string;
    lens: string;
  };
  readonly tag: { bg: string; alert: string; text: string };
  readonly statusDot: Readonly<
    Record<'working' | 'needs_input' | 'done' | 'idle' | 'failed' | 'stale' | 'ended', string>
  >;
  readonly bubbles: Readonly<Record<'plain' | 'alert' | 'failed' | 'done' | 'unknown', Bubble>>;
  readonly signs: Readonly<Record<'off' | 'away', Bubble>>;
  /** 주의가 필요한 조리대 바닥 매트(불투명: outlined()가 선 색 위에 덧칠하므로) */
  readonly mats: Readonly<Record<'needs_input' | 'failed' | 'done', FillLine>>;
  readonly tickets: Readonly<Record<'awaiting' | 'undelivered' | 'cannot_reply', FillLine>>;
  readonly badge: { bg: string; text: string };
  readonly links: Readonly<Record<'in' | 'out', string>> & { end: string };
  readonly ticket: { paper: string; reply: string; failed: string; line: string; shadow: string };
}

const STATUS_DOT = {
  working: '#fb923c',
  needs_input: '#ef4444',
  done: '#22c55e',
  idle: '#a3a3a3',
  failed: '#b91c1c',
  stale: '#737373',
  ended: '#525252',
} as const;

const BUBBLES = {
  plain: { text: '#171717', line: '#171717', bg: '#ffffff' },
  alert: { text: '#ffffff', line: '#7f1d1d', bg: '#c62828' },
  failed: { text: '#991b1b', line: '#991b1b', bg: '#ffffff' },
  done: { text: '#166534', line: '#16a34a', bg: '#f0fdf4' },
  unknown: { text: '#404040', line: '#525252', bg: '#f5f5f5' },
} as const;

const HUD = {
  bg: '#141414',
  chip: '#2a2a2a',
  chipAlert: '#5c1414',
  text: '#e5e5e5',
  textAlert: '#fecaca',
  muted: '#a3a3a3',
  liveOn: '#22c55e',
  liveOff: '#15803d',
} as const;

const CHEF = {
  outline: '#171717',
  coat: '#fafafa',
  coatShade: '#d4d4d4',
  skin: '#d9d9d9',
  eye: '#171717',
  mouth: '#737373',
  apron: '#262626',
} as const;

const EFFECTS = {
  flame: ['#f97316', '#fbbf24', '#ea580c'],
  smokeRgb: '64,64,64',
  steamRgb: '255,255,255',
  zRgb: '82,82,82',
  bell: '#a3a3a3',
  bellAlert: '#ef4444',
  plate: '#ffffff',
  plateRim: '#a3a3a3',
  plateCold: '#8a8a8a',
  lens: '#e5e5e5',
} as const;

export const KITCHEN_DAY: KitchenTheme = {
  id: 'day',
  hud: HUD,
  wall: { tile: '#ececec', grout: '#d4d4d4', trim: '#a3a3a3', baseboard: '#525252' },
  decor: {
    rail: '#8a8a8a',
    railLine: '#404040',
    shelf: '#737373',
    pot: '#bdbdbd',
    potLine: '#404040',
    hood: '#c4c4c4',
    hoodLine: '#525252',
    door: '#9e9e9e',
    doorLine: '#404040',
    doorWindow: '#e5e5e5',
  },
  floor: { tileA: '#d6d6d6', tileB: '#b8b8b8', emptyText: '#171717' },
  counter: {
    top: '#cfcfcf',
    highlight: '#f5f5f5',
    front: '#9e9e9e',
    panel: '#8a8a8a',
    line: '#262626',
    shadow: 'rgba(0,0,0,0.18)',
    burner: '#404040',
    burnerOff: '#737373',
    pan: '#262626',
    panBurnt: '#0a0a0a',
    light: null,
  },
  chef: { ...CHEF, countText: '#262626', helperAlert: '#dc2626' },
  effects: EFFECTS,
  tag: { bg: '#171717', alert: '#991b1b', text: '#fafafa' },
  statusDot: STATUS_DOT,
  bubbles: BUBBLES,
  signs: {
    off: { text: '#fafafa', bg: '#404040', line: '#171717' },
    away: { text: '#ffffff', bg: '#7a2e2e', line: '#4c1717' },
  },
  mats: {
    needs_input: { fill: '#f5d0d0', line: '#dc2626' },
    failed: { fill: '#e7d3d3', line: '#991b1b' },
    done: { fill: '#cfeed8', line: '#16a34a' },
  },
  tickets: {
    awaiting: { fill: '#ffffff', line: '#262626' },
    undelivered: { fill: '#f5f5f5', line: '#737373' },
    cannot_reply: { fill: '#d4d4d4', line: '#8a8a8a' },
  },
  badge: { bg: '#c62828', text: '#ffffff' },
  links: { in: '#dc2626', out: '#404040', end: '#ffffff' },
  ticket: {
    paper: '#ffffff',
    reply: '#e5e5e5',
    failed: '#fca5a5',
    line: '#262626',
    shadow: 'rgba(0,0,0,0.25)',
  },
};

export const KITCHEN_NIGHT: KitchenTheme = {
  id: 'night',
  hud: { ...HUD, bg: '#0a0a0a', chip: '#1f1f1f' },
  wall: { tile: '#2e2e2e', grout: '#242424', trim: '#3d3d3d', baseboard: '#141414' },
  decor: {
    rail: '#5c5c5c',
    railLine: '#141414',
    shelf: '#3d3d3d',
    pot: '#525252',
    potLine: '#141414',
    hood: '#3a3a3a',
    hoodLine: '#141414',
    door: '#3d3d3d',
    doorLine: '#0a0a0a',
    doorWindow: '#1f1f1f',
  },
  floor: { tileA: '#2b2b2b', tileB: '#212121', emptyText: '#e5e5e5' },
  counter: {
    top: '#5c5c5c',
    highlight: '#7a7a7a',
    front: '#404040',
    panel: '#363636',
    line: '#0a0a0a',
    shadow: 'rgba(0,0,0,0.35)',
    burner: '#1a1a1a',
    burnerOff: '#2e2e2e',
    pan: '#141414',
    panBurnt: '#000000',
    light: 'rgba(255,255,255,0.06)',
  },
  chef: {
    ...CHEF,
    coat: '#ededed',
    coatShade: '#bdbdbd',
    countText: '#e5e5e5',
    helperAlert: '#f87171',
  },
  effects: { ...EFFECTS, zRgb: '200,200,200', plateRim: '#737373', plateCold: '#5c5c5c' },
  tag: { bg: '#050505', alert: '#991b1b', text: '#fafafa' },
  statusDot: STATUS_DOT,
  bubbles: BUBBLES,
  signs: {
    off: { text: '#fafafa', bg: '#404040', line: '#0a0a0a' },
    away: { text: '#ffffff', bg: '#7a2e2e', line: '#2a0f0f' },
  },
  mats: {
    needs_input: { fill: '#4a1f26', line: '#f87171' },
    failed: { fill: '#3d1b1b', line: '#b91c1c' },
    done: { fill: '#173a26', line: '#4ade80' },
  },
  tickets: {
    awaiting: { fill: '#e5e5e5', line: '#0a0a0a' },
    undelivered: { fill: '#a3a3a3', line: '#262626' },
    cannot_reply: { fill: '#525252', line: '#2e2e2e' },
  },
  badge: { bg: '#c62828', text: '#ffffff' },
  links: { in: '#f87171', out: '#d4d4d4', end: '#171717' },
  ticket: {
    paper: '#e5e5e5',
    reply: '#bdbdbd',
    failed: '#f87171',
    line: '#0a0a0a',
    shadow: 'rgba(0,0,0,0.4)',
  },
};

export const KITCHEN_THEMES: Readonly<Record<ThemeId, KitchenTheme>> = {
  day: KITCHEN_DAY,
  night: KITCHEN_NIGHT,
};

/** 글자와 바탕 조합(이름, 글자색, 바탕색). 대비 테스트용 */
export function textPairs(theme: KitchenTheme): (readonly [string, string, string])[] {
  return [
    ['HUD', theme.hud.text, theme.hud.chip],
    ['HUD 경고', theme.hud.textAlert, theme.hud.chipAlert],
    ['HUD 보조', theme.hud.muted, theme.hud.bg],
    ['이름표', theme.tag.text, theme.tag.bg],
    ['이름표 경고', theme.tag.text, theme.tag.alert],
    ['티켓 배지', theme.badge.text, theme.badge.bg],
    ...Object.entries(theme.bubbles).map(([name, b]) => [`말풍선 ${name}`, b.text, b.bg] as const),
    ...Object.entries(theme.signs).map(([name, b]) => [`표지 ${name}`, b.text, b.bg] as const),
    ['빈 주방 안내', theme.floor.emptyText, theme.floor.tileA],
    ['빈 주방 안내(어두운 타일)', theme.floor.emptyText, theme.floor.tileB],
    ['보조 수', theme.chef.countText, theme.floor.tileA],
    ['보조 수(어두운 타일)', theme.chef.countText, theme.floor.tileB],
  ];
}
