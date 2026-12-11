// 스킨들이 함께 쓰는 그리기 도우미. 스킨끼리는 서로 import하지 않으므로(ESLint) 공통은 여기에 둔다.
// 스킨 고유 모양(말풍선 꼬리, 가구 등)은 각 스킨에 둔다.
import type { ToolView } from '../../shared/view.js';
import type { Painter, TextStyle } from './painter.js';

const fitCache = new Map<string, string>();

/** maxWidth에 맞게 자르고 말줄임표를 붙인다(결과 캐시) */
export function fitText(
  painter: Painter,
  value: string,
  maxWidth: number,
  style: TextStyle,
): string {
  const key = `${style.size}|${style.weight ?? ''}|${maxWidth}|${value}`;
  const cached = fitCache.get(key);
  if (cached !== undefined) return cached;
  let result = value;
  if (painter.measure(value, style) > maxWidth) {
    const chars = [...value];
    while (chars.length > 0 && painter.measure(`${chars.join('')}…`, style) > maxWidth) chars.pop();
    result = `${chars.join('')}…`;
  }
  if (fitCache.size > 500) fitCache.clear();
  fitCache.set(key, result);
  return result;
}

/** 모서리를 1px 깎은 픽셀 둥근 사각형 */
export function pill(p: Painter, x: number, y: number, w: number, h: number, color: string): void {
  p.rect(x + 1, y, w - 2, h, color);
  p.rect(x, y + 1, w, h - 2, color);
}

/** 외곽선이 있는 둥근 사각형. 선 색을 먼저 깔고 안을 채운다(채움이 반투명이면 선 색이 비친다) */
export function outlined(
  p: Painter,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  line: string,
): void {
  pill(p, x, y, w, h, line);
  pill(p, x + 1, y + 1, w - 2, h - 2, fill);
}

function lastSegment(tool: ToolView): string {
  return tool.target.split(/[\\/]/).filter(Boolean).pop() ?? '';
}

/** 도구를 짧게: 경로는 마지막 이름만 */
export function shortTool(tool: ToolView | null): string {
  if (!tool?.name) return '';
  const target = lastSegment(tool);
  return target ? `${tool.name} ${target}` : tool.name;
}

/** 대상만(없으면 도구 이름) */
export function shortTarget(tool: ToolView | null): string {
  if (!tool?.name) return '';
  return lastSegment(tool) || tool.name;
}
