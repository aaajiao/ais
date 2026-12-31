import { estimateTextWidth } from './svgText';

/**
 * Diaspora 节点标签的摆放。
 *
 * 地图式缩放下标签字号基本不变，放大只是把节点拉开，所以全图时放不下所有名字。
 * 规则：重要的先放，放不下就不画；放大后空间变大，名字自己会出现。
 */

export interface LabelRequest {
  key: string;
  /** 节点中心（屏幕 px） */
  x: number;
  y: number;
  /** 节点半径（屏幕 px） */
  r: number;
  lines: string[];
  /** 越大越先放 */
  priority: number;
  /** 正在查看的节点：一定要有名字，哪怕压到别人 */
  forced?: boolean;
}

export interface PlacedLabel {
  /** 文字锚点 */
  x: number;
  /** 第一行的 baseline */
  y: number;
  anchor: 'start' | 'end';
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface PlaceLabelsOptions {
  width: number;
  height: number;
  fontSize: number;
  lineHeight: number;
  /** 事先占住的区域（中心的艺术家名） */
  reserved?: Box[];
  /** 标签不该压住的节点 */
  obstacles?: { key: string; x: number; y: number; r: number; soft?: boolean }[];
  /** 找不到干净位置时，允许压住 `soft` 的节点（浅灰小点，字压上去还读得清）。桌面端用 */
  allowOverSoft?: boolean;
}

const GAP = 4;
const EDGE = 2;

function intersects(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
}

function boxHitsCircle(b: Box, c: { x: number; y: number; r: number }): boolean {
  const nx = Math.max(b.x0, Math.min(c.x, b.x1));
  const ny = Math.max(b.y0, Math.min(c.y, b.y1));
  return Math.hypot(nx - c.x, ny - c.y) < c.r;
}

export function placeLabels(
  requests: LabelRequest[],
  options: PlaceLabelsOptions
): Map<string, PlacedLabel> {
  const { width, height, fontSize, lineHeight, reserved = [], obstacles = [] } = options;
  const placed = new Map<string, PlacedLabel>();
  const taken: Box[] = [...reserved];

  const sorted = requests
    .filter((q) => q.x > -q.r && q.x < width + q.r && q.y > -q.r && q.y < height + q.r)
    .sort(
      (a, b) =>
        Number(b.forced ?? false) - Number(a.forced ?? false) ||
        b.priority - a.priority ||
        (a.key < b.key ? -1 : 1)
    );

  for (const q of sorted) {
    const w = Math.max(...q.lines.map((l) => estimateTextWidth(l, fontSize)));
    const h = q.lines.length * lineHeight;
    // 朝外优先：右半边的节点标签在右，左半边在左，图中间不挤
    const outward = q.x >= width / 2 ? 'start' : 'end';
    const candidates = (
      outward === 'start' ? (['start', 'end'] as const) : (['end', 'start'] as const)
    ).map((anchor) => {
      const x = anchor === 'start' ? q.x + q.r + GAP : q.x - q.r - GAP;
      const y0 = q.y - h / 2;
      const box: Box =
        anchor === 'start'
          ? { x0: x, y0, x1: x + w, y1: y0 + h }
          : { x0: x - w, y0, x1: x, y1: y0 + h };
      return { anchor, x, y: y0 + fontSize * 0.82 + (lineHeight - fontSize) / 2, box };
    });

    const inFrame = (b: Box) =>
      b.x0 >= EDGE && b.x1 <= width - EDGE && b.y0 >= 0 && b.y1 <= height;
    const clearOfLabels = (b: Box) => !taken.some((t) => intersects(b, t));
    const clearOfNodes = (b: Box, ignoreSoft = false) =>
      !obstacles.some(
        (o) => o.key !== q.key && !(ignoreSoft && o.soft) && boxHitsCircle(b, o)
      );

    const pick =
      candidates.find((c) => inFrame(c.box) && clearOfLabels(c.box) && clearOfNodes(c.box)) ??
      (options.allowOverSoft
        ? candidates.find(
            (c) => inFrame(c.box) && clearOfLabels(c.box) && clearOfNodes(c.box, true)
          )
        : undefined) ??
      (q.forced
        ? (candidates.find((c) => inFrame(c.box) && clearOfLabels(c.box)) ??
          candidates.find((c) => inFrame(c.box)) ??
          candidates[0])
        : undefined);
    if (!pick) continue;
    taken.push(pick.box);
    placed.set(q.key, { x: pick.x, y: pick.y, anchor: pick.anchor });
  }
  return placed;
}
