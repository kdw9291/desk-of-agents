// 고를 수 있는 스킨 목록. 스킨끼리는 서로 import하지 않으므로(ESLint) 목록은 web 단계에 둔다.
// 스킨 추가 = 여기에 한 줄. 테마(주간·야간)를 쓰지 않는 스킨은 theme 인자를 무시하면 된다.
import { createKitchenSkin } from './skins/kitchen/index.js';
import { KITCHEN_THEMES } from './skins/kitchen/theme.js';
import { createOfficeSkin } from './skins/office/index.js';
import { OFFICE_THEMES } from './skins/office/theme.js';
import type { Skin, SkinId } from './skins/types.js';
import type { ThemeId } from './theme.js';

export const SKIN_KEY = 'desk-of-agents.skin';

export interface SkinEntry {
  readonly id: SkinId;
  /** 배경 사진을 깔 수 있는 스킨인가. 주방은 흑백 연출을 지키려고 쓰지 않는다 */
  readonly photo: boolean;
  /** photo: 캔버스 아래에 배경 사진이 깔려 있다(사진을 쓰지 않는 스킨은 무시) */
  create(theme: ThemeId, photo?: boolean): Skin;
}

export const SKIN_CATALOG: readonly SkinEntry[] = [
  {
    id: 'office',
    photo: true,
    create: (theme, photo) => createOfficeSkin(OFFICE_THEMES[theme], { photo }),
  },
  { id: 'kitchen', photo: false, create: (theme) => createKitchenSkin(KITCHEN_THEMES[theme]) },
];

/** 저장된 값이 목록에 없으면(옛 값, 지워진 스킨) 첫 스킨 */
export function readSkin(
  stored: string | null,
  catalog: readonly SkinEntry[] = SKIN_CATALOG,
): SkinId {
  const found = catalog.find((entry) => entry.id === stored);
  const first = catalog[0];
  if (!first) throw new Error('스킨이 하나도 없음');
  return (found ?? first).id;
}

export function createSkin(
  id: SkinId,
  theme: ThemeId,
  catalog: readonly SkinEntry[] = SKIN_CATALOG,
  photo = false,
): Skin {
  const entry = catalog.find((e) => e.id === id) ?? catalog[0];
  if (!entry) throw new Error('스킨이 하나도 없음');
  return entry.create(theme, photo && entry.photo);
}

/** 이 스킨에 배경 사진을 깔 수 있는가 */
export function skinTakesPhoto(id: SkinId, catalog: readonly SkinEntry[] = SKIN_CATALOG): boolean {
  return catalog.find((e) => e.id === id)?.photo ?? false;
}
