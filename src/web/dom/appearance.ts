// 겉모습 설정: 설정 메뉴, 테마, 스킨, 언어.
// 테마: 자동이면 OS의 밝은/어두운 설정을 따르고, 고르면 그 값을 기억한다.
// 스킨: 바꾸면 Skin 객체만 바꿔 끼운다(장면·애니메이션은 그대로 이어진다).
import {
  detectLocale,
  isLocale,
  LOCALE_NAMES,
  LOCALES,
  setLocale,
  t,
  type Locale,
} from '../i18n.js';
import { createSkin, readSkin, SKIN_CATALOG, SKIN_KEY, skinTakesPhoto } from '../skin-catalog.js';
import type { SkinId } from '../skins/types.js';
import {
  isThemeChoice,
  readChoice,
  resolveTheme,
  THEME_CHOICES,
  THEME_KEY,
  type ThemeChoice,
} from '../theme.js';
import type { OfficeCanvas } from './office-canvas.js';
import type { PhotoBackdrop } from './photo-backdrop.js';
import { byId, el, readStored, writeStored } from './page-kit.js';

/** 바깥을 누르거나 Esc로 설정 메뉴를 닫는다 */
export function setupSettingsMenu(): void {
  const menu = byId('settings') as HTMLDetailsElement;
  document.addEventListener('click', (event) => {
    if (menu.open && !menu.contains(event.target as Node)) menu.open = false;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.open) {
      menu.open = false;
      menu.querySelector('summary')?.focus();
    }
  });
}

export interface ThemeControls {
  /** 언어가 바뀌면 테마·스킨 선택지 이름을 다시 붙인다 */
  relabel(): void;
}

export function setupThemeAndSkin(office: OfficeCanvas, backdrop: PhotoBackdrop): ThemeControls {
  const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
  const skinSelect = byId('skin') as HTMLSelectElement;
  const themeSelect = byId('theme') as HTMLSelectElement;
  let themeChoice: ThemeChoice = 'auto';
  let skinChoice: SkinId = 'office';

  function apply(): void {
    const id = resolveTheme(themeChoice, darkQuery.matches);
    document.documentElement.dataset['theme'] = id;
    // 배경 사진은 사진을 쓰는 스킨(오피스)에서 사진이 읽혔을 때만 깐다
    const photo = backdrop.active && skinTakesPhoto(skinChoice);
    backdrop.setTheme(id);
    office.setSkin(createSkin(skinChoice, id, SKIN_CATALOG, photo));
    office.setBackdrop(photo ? backdrop : null);
  }

  function relabel(): void {
    for (const option of themeSelect.options) {
      if (isThemeChoice(option.value)) option.textContent = t().page.themes[option.value];
    }
    for (const option of skinSelect.options) {
      option.textContent = t().page.skins[option.value as SkinId] ?? option.value;
    }
  }

  // 스킨
  for (const entry of SKIN_CATALOG) {
    const option = el('option');
    option.value = entry.id;
    skinSelect.append(option);
  }
  // 고를 것이 하나뿐이면 바꿀 수 없음을 보여 준다
  skinSelect.disabled = SKIN_CATALOG.length < 2;
  skinChoice = readSkin(readStored(SKIN_KEY));
  skinSelect.value = skinChoice;
  skinSelect.addEventListener('change', () => {
    skinChoice = readSkin(skinSelect.value);
    writeStored(SKIN_KEY, skinChoice);
    apply();
  });

  // 테마
  for (const choice of THEME_CHOICES) {
    const option = el('option');
    option.value = choice;
    themeSelect.append(option);
  }
  themeChoice = readChoice(readStored(THEME_KEY));
  themeSelect.value = themeChoice;
  relabel();
  apply();
  themeSelect.addEventListener('change', () => {
    if (!isThemeChoice(themeSelect.value)) return;
    themeChoice = themeSelect.value;
    writeStored(THEME_KEY, themeChoice);
    apply();
  });
  darkQuery.addEventListener('change', () => {
    if (themeChoice === 'auto') apply();
  });
  backdrop.onChange(apply);

  return { relabel };
}

const LOCALE_KEY = 'desk-of-agents.locale';
type StaticKey =
  | 'language'
  | 'historyTitle'
  | 'historyFilter'
  | 'historyEmpty'
  | 'historyKind'
  | 'historyPrev'
  | 'historyNext'
  | 'sort'
  | 'theme'
  | 'settings'
  | 'skin'
  | 'notify'
  | 'sessions'
  | 'sessionsEmpty'
  | 'messages'
  | 'messagesEmpty'
  | 'unansweredOnly'
  | 'photo'
  | 'photoPick'
  | 'photoClear'
  | 'photoFit'
  | 'photoBlur'
  | 'photoVeil'
  | 'photoPixelate'
  | 'photoHint';
const STATIC_KEYS: readonly string[] = [
  'language',
  'historyTitle',
  'historyFilter',
  'historyEmpty',
  'historyKind',
  'historyPrev',
  'historyNext',
  'sort',
  'theme',
  'settings',
  'skin',
  'notify',
  'sessions',
  'sessionsEmpty',
  'messages',
  'messagesEmpty',
  'unansweredOnly',
  'photo',
  'photoPick',
  'photoClear',
  'photoFit',
  'photoBlur',
  'photoVeil',
  'photoPixelate',
  'photoHint',
];

/** 언어를 고르고, 바뀌면 고정 문구를 바꾼 뒤 onChange로 나머지(선택지·목록)를 다시 그리게 한다 */
export function setupLanguage(onChange: () => void): void {
  const select = byId('language') as HTMLSelectElement;

  function apply(locale: Locale): void {
    setLocale(locale);
    document.documentElement.lang = locale;
    for (const node of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
      const key = node.dataset['i18n'] ?? '';
      if (STATIC_KEYS.includes(key)) node.textContent = t().page[key as StaticKey];
    }
    onChange();
  }

  for (const locale of LOCALES) {
    const option = el('option', undefined, LOCALE_NAMES[locale]);
    option.value = locale;
    select.append(option);
  }
  const initial = detectLocale(readStored(LOCALE_KEY), navigator.languages);
  select.value = initial;
  apply(initial);
  select.addEventListener('change', () => {
    if (!isLocale(select.value)) return;
    writeStored(LOCALE_KEY, select.value);
    apply(select.value);
  });
}
