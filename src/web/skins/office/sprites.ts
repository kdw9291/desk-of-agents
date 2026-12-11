// 오피스 스킨 스프라이트와 색(시안 B, .dev-flow/design/s4-mockup-b.html).
// 문자 키: K 외곽선, H 머리, S 피부, E 눈, M 입, B 셔츠, G 보조 셔츠. '.'은 투명.
import { defineSprite, type Palette } from '../../render/sprite.js';

export const PERSON = defineSprite([
  '...KKKKKK...',
  '..KHHHHHHK..',
  '.KHHHHHHHHK.',
  '.KHSSSSSSHK.',
  '.KSSESSESSK.',
  '.KSSSSSSSSK.',
  '..KSSMMSSK..',
  '...KSSSSK...',
  '..KBBBBBBK..',
  '.KBBBBBBBBK.',
  'KBBBBBBBBBBK',
  'KBBBBBBBBBBK',
  'KBBBBBBBBBBK',
]);

/** 졸 때: 머리(0~7행)만 따로 그려 아래로 내린다. 눈·입은 피부색으로 덮는다 */
export const PERSON_HEAD = defineSprite([
  '...KKKKKK...',
  '..KHHHHHHK..',
  '.KHHHHHHHHK.',
  '.KHSSSSSSHK.',
  '.KSSSSSSSSK.',
  '.KSSSSSSSSK.',
  '..KSSSSSSK..',
  '...KSSSSK...',
]);
export const PERSON_BODY = defineSprite([
  '..KBBBBBBK..',
  '.KBBBBBBBBK.',
  'KBBBBBBBBBBK',
  'KBBBBBBBBBBK',
  'KBBBBBBBBBBK',
]);

/** 서브에이전트 보조 직원 8×9(책상 옆에 서 있음) */
export const HELPER = defineSprite([
  '..KKKK..',
  '.KHHHHK.',
  'KHSSSSHK',
  'KSESSESK',
  '.KSSSSK.',
  '.KGGGGK.',
  'KGGGGGGK',
  'KGGGGGGK',
  '.KK..KK.',
]);

export const OUTLINE = '#2a1f1a';
export const SKIN = '#f2c9a0';
export const HAIRS = [
  '#3b2a20',
  '#c58b3c',
  '#1f1f2e',
  '#8c2f2f',
  '#5b3a6e',
  '#7a4a2a',
  '#2d4a3e',
  '#444444',
];
export const SHIRTS = [
  '#3b6fd8',
  '#d8573b',
  '#3ba86b',
  '#8a5bd8',
  '#d8a13b',
  '#5b8a99',
  '#c0577f',
  '#4a6fa5',
];

export const HELPER_PALETTE: Palette = {
  K: OUTLINE,
  H: '#e0c070',
  S: SKIN,
  E: '#1b1b1b',
  G: '#2f9e6b',
};

/** 세션 id로 고르는 고정 색(화면을 새로 고쳐도 같은 사람은 같은 옷) */
export function personPalette(id: string): Palette {
  // FNV-1a + 마무리 섞기: 끝 글자만 다른 id도 색이 고르게 갈리게 한다.
  let h = 0x811c9dc5;
  for (const ch of id) h = Math.imul(h ^ (ch.codePointAt(0) ?? 0), 0x01000193);
  h ^= h >>> 16;
  h = Math.imul(h, 0x45d9f3b);
  h = (h ^ (h >>> 16)) >>> 0;
  return {
    K: OUTLINE,
    H: HAIRS[h % HAIRS.length] ?? '#444444',
    S: SKIN,
    E: '#1b1b1b',
    M: '#b5655a',
    B: SHIRTS[(h >>> 3) % SHIRTS.length] ?? '#3b6fd8',
  };
}
