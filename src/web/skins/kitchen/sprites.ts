// 주방 스킨 스프라이트. 전부 코드로 직접 그린 오리지널 도트다.
// 문자 키: K 외곽선, W 조리복·모자, C 조리복 그늘, S 피부(회색조), E 눈, M 입, A 검은 앞치마·모자. '.'은 투명.
import { defineSprite, type Palette } from '../../render/sprite.js';
import type { KitchenTheme } from './theme.js';

/** 백 셰프 12×16: 높은 조리모, 흰 조리복. 아래쪽은 조리대에 가린다 */
export const CHEF = defineSprite([
  '..KKKKKKKK..',
  '.KWWWWWWWWK.',
  '.KWWWCWWWWK.',
  '..KWWWWWWK..',
  '..KKKKKKKK..',
  '.KSSSSSSSSK.',
  '.KSSESSESSK.',
  '.KSSSSSSSSK.',
  '..KSSMMSSK..',
  '...KSSSSK...',
  '..KWWKKWWK..',
  '.KWWWCWWWWK.',
  'KWWWWKWWWWWK',
  'KWWWWWWWWWWK',
  'KWWWWKWWWWWK',
  'KWWWWWWWWWWK',
]);

/** 흑 보조 8×10: 검은 모자와 검은 앞치마 */
export const HELPER = defineSprite([
  '..KKKK..',
  '.KAAAAK.',
  'KSSSSSSK',
  'KSESSESK',
  '.KSSSSK.',
  '.KWAAWK.',
  'KWAAAAWK',
  'KAAAAAAK',
  'KAAAAAAK',
  '.KK..KK.',
]);

export function chefPalette(c: KitchenTheme): Palette {
  const k = c.chef;
  return { K: k.outline, W: k.coat, C: k.coatShade, S: k.skin, E: k.eye, M: k.mouth, A: k.apron };
}
