// 화면 모듈들이 같이 쓰는 작은 도구와 공유 상태.
// 보안: 모든 데이터는 textContent로만 넣는다(innerHTML 금지, ESLint로 강제).
import type { OfficeView } from '../../shared/view.js';
import type { Arrangement } from '../scene/arrange.js';

/** 화면 전체가 함께 보는 상태. 서버가 보낸 마지막 화면과 정렬·숨기기 */
export interface PageState {
  latest: OfficeView | null;
  arrangement: Arrangement;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function byId(id: string): HTMLElement {
  const node = document.getElementById(id);
  if (!node) throw new Error(`#${id} 없음`);
  return node;
}

export function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // 저장소를 쓸 수 없는 환경(사생활 모드 등)
  }
}

export function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 저장 실패해도 이번 화면에는 적용한다.
  }
}
