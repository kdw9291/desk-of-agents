// 오피스 스킨의 색 테마. 그리기 코드(index.ts)는 색을 직접 쓰지 않고 이 값만 쓴다.
// 테마는 스킨을 만들 때 넘기는 값이다: createOfficeSkin(OFFICE_NIGHT).
// 스프라이트 모양과 사람별 머리·옷 색(sprites.ts)은 테마와 무관하게 같다.

export type OfficeThemeId = 'day' | 'night';

interface Bubble {
  text: string;
  line: string;
  bg: string;
}

interface FillLine {
  fill: string;
  line: string;
}

export interface OfficeTheme {
  readonly id: OfficeThemeId;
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
  readonly wall: {
    plaster: string;
    wainscot: string;
    wainscotLine: string;
    wainscotTop: string;
    baseboard: string;
  };
  readonly decor: {
    window: string;
    windowLine: string;
    blind: string;
    /** 밤하늘 별(없으면 null) */
    stars: string | null;
    shelf: string;
    shelfLine: string;
    books: readonly string[];
    board: string;
    boardLine: string;
    boardInk: string;
    stickies: readonly [string, string, string];
    clockFace: string;
    clockLine: string;
    clockHand: string;
    clockSecond: string;
    picture: string;
    pictureLine: string;
    pictureHill: string;
    pictureSun: string;
    door: string;
    doorLine: string;
    doorPanel: string;
    doorKnob: string;
    pot: string;
    potRim: string;
    leafDark: string;
    leafLight: string;
  };
  readonly floor: { plankA: string; plankB: string; seam: string; emptyText: string };
  readonly desk: {
    chair: string;
    chairLine: string;
    front: string;
    top: string;
    highlight: string;
    drawer: string;
    handle: string;
    shadow: string;
    laptop: string;
    laptopLine: string;
    laptopClosed: string;
    screenDot: string;
    screenDotFailed: string;
    /** 작업 중 화면 빛 "r,g,b" */
    glowRgb: string;
    mug: string;
    mugLine: string;
    /** 자리에 사람이 있을 때 책상 위를 비추는 불빛(없으면 null) */
    lamp: string | null;
  };
  readonly person: { eye: string; frown: string; helperAlert: string; countText: string };
  /** haloRgb: 배경 사진 위에서 Zzz 같은 글자 뒤에 까는 번짐 색 */
  readonly effects: { zRgb: string; smokeRgb: string; lens: string; haloRgb: string };
  readonly tag: { bg: string; alert: string; text: string };
  readonly statusDot: Readonly<
    Record<'working' | 'needs_input' | 'done' | 'idle' | 'failed' | 'stale' | 'ended', string>
  >;
  readonly bubbles: Readonly<Record<'plain' | 'alert' | 'failed' | 'done' | 'unknown', Bubble>>;
  readonly signs: Readonly<Record<'off' | 'away', Bubble>>;
  readonly rugs: Readonly<Record<'needs_input' | 'failed' | 'done', FillLine>>;
  readonly notes: Readonly<Record<'awaiting' | 'undelivered' | 'cannot_reply', FillLine>>;
  readonly badge: { bg: string; text: string };
  readonly links: Readonly<Record<'in' | 'out', string>> & { end: string };
  readonly envelope: { paper: string; reply: string; failed: string; line: string; shadow: string };
}

const STATUS_DOT = {
  working: '#3b82f6',
  needs_input: '#ef4444',
  done: '#22c55e',
  idle: '#9ca3af',
  failed: '#f97316',
  stale: '#6b7280',
  ended: '#4b5563',
} as const;

const BUBBLES = {
  plain: { text: '#111827', line: '#2a1f1a', bg: '#ffffff' },
  alert: { text: '#b91c1c', line: '#b91c1c', bg: '#fff1f1' },
  failed: { text: '#9a3412', line: '#c2410c', bg: '#fff7ed' },
  done: { text: '#15803d', line: '#16a34a', bg: '#f0fdf4' },
  unknown: { text: '#4b5563', line: '#6b7280', bg: '#ffffff' },
} as const;

const HUD = {
  bg: '#151821',
  chip: '#232838',
  chipAlert: '#3b1d22',
  text: '#d1d5db',
  textAlert: '#fecaca',
  muted: '#9ca3af',
  liveOn: '#22c55e',
  liveOff: '#15803d',
} as const;

const BOOKS = ['#c0392b', '#2e86c1', '#27ae60', '#f1c40f', '#8e44ad', '#e67e22', '#16a085'];

/** 주간: 시안 B 원래 색 */
export const OFFICE_DAY: OfficeTheme = {
  id: 'day',
  hud: HUD,
  wall: {
    plaster: '#e9e1d3',
    wainscot: '#9c7b5b',
    wainscotLine: '#8a6a4c',
    wainscotTop: '#7a5c40',
    baseboard: '#5e4530',
  },
  decor: {
    window: '#bfe3f2',
    windowLine: '#5a4636',
    blind: '#a9cfe0',
    stars: null,
    shelf: '#7a5233',
    shelfLine: '#4a3020',
    books: BOOKS,
    board: '#fbfbfd',
    boardLine: '#9aa3b2',
    boardInk: '#3b6fd8',
    stickies: ['#fde68a', '#fbcfe8', '#bbf7d0'],
    clockFace: '#f5f5f0',
    clockLine: '#3a3a44',
    clockHand: '#222222',
    clockSecond: '#d8573b',
    picture: '#a7d3a1',
    pictureLine: '#6b4a2e',
    pictureHill: '#5f9b59',
    pictureSun: '#f7e08a',
    door: '#a77b4f',
    doorLine: '#5e4530',
    doorPanel: '#946a42',
    doorKnob: '#f1c40f',
    pot: '#b5653a',
    potRim: '#8f4e2c',
    leafDark: '#3f8f4f',
    leafLight: '#4fa35f',
  },
  floor: { plankA: '#c89f6e', plankB: '#c49a68', seam: '#b48a5a', emptyText: '#3f2a17' },
  desk: {
    chair: '#4b5266',
    chairLine: '#262a36',
    front: '#8a5d33',
    top: '#b07a45',
    highlight: '#c99463',
    drawer: '#7c522c',
    handle: '#d6b27a',
    shadow: 'rgba(60,35,15,0.28)',
    laptop: '#d5dae1',
    laptopLine: '#4a4f5c',
    laptopClosed: '#9aa0a8',
    screenDot: '#ffffff',
    screenDotFailed: '#ff5a4f',
    glowRgb: '120,190,255',
    mug: '#efe8d8',
    mugLine: '#6b6257',
    lamp: null,
  },
  person: { eye: '#1b1b1b', frown: '#7a2e2e', helperAlert: '#b91c1c', countText: '#2a1f1a' },
  effects: { zRgb: '60,70,90', smokeRgb: '70,70,80', lens: '#bfe3f2', haloRgb: '255,255,255' },
  tag: { bg: '#151821', alert: '#7f1d1d', text: '#f9fafb' },
  statusDot: STATUS_DOT,
  bubbles: BUBBLES,
  signs: {
    off: { text: '#f3f4f6', bg: '#374151', line: '#1f2937' },
    away: { text: '#ffffff', bg: '#7a2e2e', line: '#4c1717' },
  },
  rugs: {
    needs_input: { fill: 'rgba(254,202,202,0.7)', line: '#ef4444' },
    failed: { fill: 'rgba(254,215,170,0.7)', line: '#f97316' },
    done: { fill: 'rgba(187,247,208,0.7)', line: '#22c55e' },
  },
  notes: {
    awaiting: { fill: '#ffe27a', line: '#b59a3a' },
    undelivered: { fill: '#ffffff', line: '#8a8f99' },
    cannot_reply: { fill: '#d6d3cd', line: '#9b958a' },
  },
  badge: { bg: '#dc2626', text: '#ffffff' },
  links: { in: '#dc2626', out: '#2563eb', end: '#ffffff' },
  envelope: {
    paper: '#ffffff',
    reply: '#dbeafe',
    failed: '#ffc9c9',
    line: '#9aa3b2',
    shadow: 'rgba(0,0,0,0.15)',
  },
};

/**
 * 야간: 불 꺼진 사무실. 벽·바닥·가구는 어둡게, 사람이 있는 책상만 스탠드 불빛.
 * 말풍선·이름표·쪽지처럼 읽어야 하는 것은 밝게 둬서 대비를 지킨다.
 */
export const OFFICE_NIGHT: OfficeTheme = {
  id: 'night',
  hud: { ...HUD, bg: '#0b0d14', chip: '#1c2030' },
  wall: {
    plaster: '#2a2f45',
    wainscot: '#3b3040',
    wainscotLine: '#332836',
    wainscotTop: '#2c2230',
    baseboard: '#1f1720',
  },
  decor: {
    window: '#13203d',
    windowLine: '#241c26',
    blind: '#1d2c4d',
    stars: '#fef3c7',
    shelf: '#3d2b22',
    shelfLine: '#241812',
    books: ['#7a2e2a', '#2b4f6e', '#2d5e40', '#7d6a2a', '#53346a', '#7a4a26', '#22574f'],
    board: '#8e95a6',
    boardLine: '#4b5263',
    boardInk: '#2c4f9e',
    stickies: ['#9c8a4a', '#94788a', '#6f9480'],
    clockFace: '#9a9a94',
    clockLine: '#1f1f27',
    clockHand: '#111111',
    clockSecond: '#a3402a',
    picture: '#4b6a4a',
    pictureLine: '#33241a',
    pictureHill: '#334f32',
    pictureSun: '#c9c4a0',
    door: '#4f3a29',
    doorLine: '#2a1e15',
    doorPanel: '#463322',
    doorKnob: '#c9a227',
    pot: '#5c3524',
    potRim: '#45271a',
    leafDark: '#1f4a2a',
    leafLight: '#2a5c36',
  },
  floor: { plankA: '#4a3a2c', plankB: '#463728', seam: '#3a2d21', emptyText: '#f1e4d0' },
  desk: {
    chair: '#2c3040',
    chairLine: '#141620',
    front: '#4a3220',
    top: '#5e4129',
    highlight: '#6f4e32',
    drawer: '#3f2a19',
    handle: '#a88a5a',
    shadow: 'rgba(0,0,0,0.35)',
    laptop: '#9aa1ad',
    laptopLine: '#262a33',
    laptopClosed: '#5c6270',
    screenDot: '#e0f2ff',
    screenDotFailed: '#ff5a4f',
    glowRgb: '140,200,255',
    mug: '#b9b2a4',
    mugLine: '#3f3a33',
    lamp: 'rgba(255,214,140,0.22)',
  },
  person: { eye: '#1b1b1b', frown: '#7a2e2e', helperAlert: '#fca5a5', countText: '#f1e4d0' },
  effects: { zRgb: '200,210,235', smokeRgb: '170,170,180', lens: '#9fc7dc', haloRgb: '0,0,0' },
  tag: { bg: '#05060a', alert: '#991b1b', text: '#f9fafb' },
  statusDot: STATUS_DOT,
  bubbles: BUBBLES,
  signs: {
    off: { text: '#f3f4f6', bg: '#374151', line: '#111827' },
    away: { text: '#ffffff', bg: '#7a2e2e', line: '#2a0f0f' },
  },
  rugs: {
    // 불투명: outlined()는 테두리 색 위에 안쪽 색을 덧칠하므로 반투명이면 테두리 색이 비친다
    needs_input: { fill: '#4a1f26', line: '#f87171' },
    failed: { fill: '#4a2c17', line: '#fb923c' },
    done: { fill: '#173a26', line: '#4ade80' },
  },
  notes: {
    awaiting: { fill: '#f5d65e', line: '#8a7426' },
    undelivered: { fill: '#e5e7eb', line: '#6b7280' },
    cannot_reply: { fill: '#9c978e', line: '#5f5a52' },
  },
  badge: { bg: '#dc2626', text: '#ffffff' },
  links: { in: '#f87171', out: '#60a5fa', end: '#e5e7eb' },
  envelope: {
    paper: '#f3f4f6',
    reply: '#bfdbfe',
    failed: '#fca5a5',
    line: '#6b7280',
    shadow: 'rgba(0,0,0,0.35)',
  },
};

export const OFFICE_THEMES: Readonly<Record<OfficeThemeId, OfficeTheme>> = {
  day: OFFICE_DAY,
  night: OFFICE_NIGHT,
};

/** 글자와 바탕 조합 전체(명도 대비 4.5:1 테스트 대상) */
export function textPairs(theme: OfficeTheme): (readonly [string, string, string])[] {
  return [
    ['HUD', theme.hud.text, theme.hud.chip],
    ['HUD 경고', theme.hud.textAlert, theme.hud.chipAlert],
    ['HUD 보조', theme.hud.muted, theme.hud.bg],
    ['이름표', theme.tag.text, theme.tag.bg],
    ['이름표 경고', theme.tag.text, theme.tag.alert],
    ['쪽지 배지', theme.badge.text, theme.badge.bg],
    ...Object.entries(theme.bubbles).map(([name, b]) => [`말풍선 ${name}`, b.text, b.bg] as const),
    ...Object.entries(theme.signs).map(([name, b]) => [`표지 ${name}`, b.text, b.bg] as const),
    ['빈 사무실 안내', theme.floor.emptyText, theme.floor.plankA],
    ['빈 사무실 안내(이음매)', theme.floor.emptyText, theme.floor.plankB],
  ];
}
