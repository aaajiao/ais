import type {
  VizArtwork,
  VizEdition,
} from '@/hooks/queries/useVisualizationData';
import type { EditionStatus } from '@/lib/database.types';
import { estimateTextWidth } from './svgText';
import { playButtonRoom } from './timelineLayout';

// ─── Ownership state encoding (M2) ──────────────────────────────────────────
// 把 9 个 EditionStatus 聚合成 3 桶 + 1 个独立"degenerate"叠加层。
//
// 视觉态：
//   HELD     —— stroke-only（仅描边，无填充）
//   EXTERNAL —— pattern fill（细点阵）
//   DEPARTED —— solid fill（默认）
// DEGENERATE 是叠加层：任何 edition 是 lost / damaged 都给 isDegenerate=true，
// 视觉上在主桶 fill 之上画一个 X 标记。
//
// 数据驱动：所有判断都基于 `OWNERSHIP_STATUS_MAP`，新增 status 只需更新这个 map。
// 这是 ts 编译器的 Record<EditionStatus, ...> 保证 —— 漏写任何一个 status 都会
// 在 typecheck 阶段就被挡住。

export type OwnershipBucket = 'held' | 'external' | 'departed';

export const OWNERSHIP_STATUS_MAP: Record<
  EditionStatus,
  { bucket: OwnershipBucket; degenerate: boolean }
> = {
  in_production: { bucket: 'held', degenerate: false },
  in_studio: { bucket: 'held', degenerate: false },
  at_gallery: { bucket: 'external', degenerate: false },
  at_museum: { bucket: 'external', degenerate: false },
  in_transit: { bucket: 'external', degenerate: false },
  sold: { bucket: 'departed', degenerate: false },
  gifted: { bucket: 'departed', degenerate: false },
  lost: { bucket: 'departed', degenerate: true },
  damaged: { bucket: 'departed', degenerate: true },
};

export interface ArtworkOwnershipState {
  bucket: OwnershipBucket;
  isDegenerate: boolean;
}

// 聚合优先级（"最外溢"优先）：
//   有 DEPARTED edition → DEPARTED
//   否则有 EXTERNAL    → EXTERNAL
//   否则全部 HELD       → HELD
// 没有 edition 的作品默认归 HELD（仍在艺术家手里 / 未实例化）。
// degenerate 独立：只要任意 edition 是 lost / damaged，整件作品标 degenerate。
const BUCKET_PRIORITY: Record<OwnershipBucket, number> = {
  held: 0,
  external: 1,
  departed: 2,
};

export function getArtworkOwnershipState(
  artwork: Pick<VizArtwork, 'id'>,
  editions: VizEdition[]
): ArtworkOwnershipState {
  let topBucket: OwnershipBucket = 'held';
  let topPriority = -1; // -1 表示还没有 edition，最终如果没找到任何 edition 就保持 held
  let isDegenerate = false;

  for (const ed of editions) {
    if (ed.artwork_id !== artwork.id) continue;
    const entry = OWNERSHIP_STATUS_MAP[ed.status];
    if (!entry) continue; // 防御：未来如果 DB 加了新 status 但 map 漏了，不崩溃
    if (entry.degenerate) isDegenerate = true;
    const prio = BUCKET_PRIORITY[entry.bucket];
    if (prio > topPriority) {
      topPriority = prio;
      topBucket = entry.bucket;
    }
  }

  return { bucket: topBucket, isDegenerate };
}

// ─── parseYearAnchor ────────────────────────────────────────────────────────
// 解析 year 字段：'2017' / '2014-2015' / '2014–2015' / 'circa 2010' / null
// 返回 anchor year（用于确定列），找不到 4 位数字串则返回 null。
export function parseYearAnchor(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const match = raw.match(/(\d{4})/);
  if (!match) return null;
  const y = Number(match[1]);
  if (Number.isNaN(y) || y < 1900 || y > 2100) return null;
  return y;
}

// ─── buildHistoryMonthBuckets ───────────────────────────────────────────────
// 历史月份密度桶。'YYYY-MM' → count（保留原有逻辑）
export function buildHistoryMonthBuckets(
  history: { created_at: string }[]
): { entries: Array<[string, number]>; max: number } {
  const map = new Map<string, number>();
  for (const h of history) {
    const m = (h.created_at ?? '').slice(0, 7);
    if (!m) continue;
    map.set(m, (map.get(m) ?? 0) + 1);
  }
  const entries = Array.from(map.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  );
  const max = entries.length > 0 ? Math.max(...entries.map((e) => e[1])) : 0;
  return { entries, max };
}

// ─── buildHistoryDensityYear ────────────────────────────────────────────────
// gapNote 数据：找历史记录最密集的那一年。recent = 该年的记录数，total = 全部
// 记录数，year = 该年份。total === 0 / 全部 year 解析失败时返回 null（让组件
// 隐藏 gapNote 而不是显示 "0 / 0 条历史在 NaN 年的几周内"）。
export function buildHistoryDensityYear(
  history: { created_at: string }[]
): { recent: number; total: number; year: number } | null {
  if (history.length === 0) return null;
  const yearCount = new Map<number, number>();
  let total = 0;
  for (const h of history) {
    const m = (h.created_at ?? '').match(/^(\d{4})/);
    if (!m) continue;
    const y = Number(m[1]);
    if (Number.isNaN(y)) continue;
    yearCount.set(y, (yearCount.get(y) ?? 0) + 1);
    total += 1;
  }
  if (total === 0 || yearCount.size === 0) return null;
  let topYear = -1;
  let topCount = -1;
  for (const [y, c] of yearCount.entries()) {
    if (c > topCount) {
      topCount = c;
      topYear = y;
    }
  }
  return { recent: topCount, total, year: topYear };
}

// ─── Swimlane ───────────────────────────────────────────────────────────────

export interface Swimlane {
  /** 内部 key：raw type 字符串，null type 用字面值 '__untyped__' */
  type: string;
  /** 显示给用户：null → '(untyped)'，否则就是 type 本身 */
  displayLabel: string;
  count: number;
  artworks: VizArtwork[];
}

const UNTYPED_KEY = '__untyped__';
const UNTYPED_LABEL = '(untyped)';

// ─── buildSwimlanes ─────────────────────────────────────────────────────────
// 把作品按 distinct type 分组（null 单独一组），按 count desc 排序，
// 同时推断连续年份区间。
export function buildSwimlanes(artworks: VizArtwork[]): {
  swimlanes: Swimlane[];
  yearRange: number[];
} {
  const map = new Map<string, VizArtwork[]>();

  for (const a of artworks) {
    const key = a.type ?? UNTYPED_KEY;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(a);
  }

  // 排序：count desc，tie 时 displayLabel asc
  const swimlanes: Swimlane[] = Array.from(map.entries())
    .map(([key, arts]) => ({
      type: key,
      displayLabel: key === UNTYPED_KEY ? UNTYPED_LABEL : key,
      count: arts.length,
      artworks: arts,
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.displayLabel.localeCompare(b.displayLabel);
    });

  // 推断连续年份区间
  const yearSet = new Set<number>();
  for (const a of artworks) {
    const y = parseYearAnchor(a.year);
    if (y !== null) yearSet.add(y);
  }

  const yearRange: number[] = [];
  if (yearSet.size > 0) {
    const sorted = Array.from(yearSet).sort((a, b) => a - b);
    const minY = sorted[0];
    const maxY = sorted[sorted.length - 1];
    for (let y = minY; y <= maxY; y++) yearRange.push(y);
  }

  return { swimlanes, yearRange };
}

// ─── swimlaneHeight ─────────────────────────────────────────────────────────
// log1p 归一化：count=1 → min，count=maxCount → max，中间值按 log scale 内插。
export function swimlaneHeight(
  count: number,
  maxCount: number,
  min = 16,
  max = 64
): number {
  if (maxCount <= 0) return min;
  if (count <= 0) return min;
  const ratio = Math.log1p(count) / Math.log1p(maxCount);
  return min + ratio * (max - min);
}

// ─── filterArtworksByYearCutoff ─────────────────────────────────────────────
// 给定 cutoff year（含），返回 anchor year <= cutoff 的作品。
// year 无法解析的作品视为不在范围内（保守，不显示）。
export function filterArtworksByYearCutoff(
  artworks: VizArtwork[],
  cutoffYear: number
): VizArtwork[] {
  return artworks.filter((a) => {
    const y = parseYearAnchor(a.year);
    return y !== null && y <= cutoffYear;
  });
}

// ─── LaneStats（M2 Y 轴 pin 交互） ──────────────────────────────────────────
// 为单条 swimlane 聚合：作品数 / edition 数 / ownership 4 项 / year span。
//
// ownership 计数遵循 `StrataBlock` 的渲染语义 —— `bucket` 与 `degenerate` 是
// 正交两轴：bucket 始终 +1（held/external/departed 之一），isDegenerate=true
// 时**额外** degenerate +1。这跟图例 5 种 glyph 保持一致（4 桶 + degenerate
// overlay），不是 XOR 关系。
//
// yearSpan：从 swimlane.artworks 取 anchor year，全部 unknown 时返回 null。

export interface LaneStats {
  type: string;
  displayLabel: string;
  artworkCount: number;
  editionCount: number;
  ownership: {
    held: number;
    external: number;
    departed: number;
    degenerate: number;
  };
  yearSpan: { min: number; max: number } | null;
}

export function buildLaneStats(
  swimlanes: Swimlane[],
  ownershipMap: Map<string, ArtworkOwnershipState>,
  editions: VizEdition[]
): Map<string, LaneStats> {
  const result = new Map<string, LaneStats>();

  for (const sl of swimlanes) {
    const artworkIds = new Set<string>();
    for (const a of sl.artworks) {
      if (a.id) artworkIds.add(a.id);
    }

    let editionCount = 0;
    for (const ed of editions) {
      if (artworkIds.has(ed.artwork_id)) editionCount++;
    }

    const ownership = { held: 0, external: 0, departed: 0, degenerate: 0 };
    let yearMin: number | null = null;
    let yearMax: number | null = null;

    for (const a of sl.artworks) {
      const own = ownershipMap.get(a.id) ?? {
        bucket: 'held' as const,
        isDegenerate: false,
      };
      // bucket 始终 +1
      ownership[own.bucket]++;
      // degenerate 独立 overlay（不替代 bucket，按 OR 而非 XOR）
      if (own.isDegenerate) ownership.degenerate++;

      const y = parseYearAnchor(a.year);
      if (y !== null) {
        if (yearMin === null || y < yearMin) yearMin = y;
        if (yearMax === null || y > yearMax) yearMax = y;
      }
    }

    result.set(sl.type, {
      type: sl.type,
      displayLabel: sl.displayLabel,
      artworkCount: sl.artworks.length,
      editionCount,
      ownership,
      yearSpan:
        yearMin !== null && yearMax !== null
          ? { min: yearMin, max: yearMax }
          : null,
    });
  }

  return result;
}

// ─── stackPositionFor ───────────────────────────────────────────────────────
// 给定 cell 内作品数和带高，返回每个作品的 (row, col)。
// 先竖直堆（row 递增），行满了水平后移一格（col 递增，row 重置为 0）。
//
// blockSize: 方块边长（像素）
// gap: 方块间距（像素）
// swimlaneH: 带的总高度（像素）
export function stackPositionFor(
  artworksInCell: number,
  blockSize: number,
  gap: number,
  swimlaneH: number
): Array<{ row: number; col: number }> {
  const cellHeight = blockSize + gap;
  const maxRowsInLane = Math.max(1, Math.floor(swimlaneH / cellHeight));

  const positions: Array<{ row: number; col: number }> = [];
  for (let i = 0; i < artworksInCell; i++) {
    positions.push({
      row: i % maxRowsInLane,
      col: Math.floor(i / maxRowsInLane),
    });
  }
  return positions;
}

// ─── layoutStrata ───────────────────────────────────────────────────────────
// 画布上所有尺寸的单一来源。电脑和手机是两套：
//   - 电脑：画布固定 800 个单位宽，再由 viewBox 撑满容器，图和字一起放大。
//   - 手机：画布宽度 = 容器的实际像素，1 单位 = 1px，字号就是字号，不会被缩小。
//     不到 NARROW_W 时类型名放到带的上方，把整个宽度让给年份。

const DESKTOP_CANVAS_W = 800;
const NARROW_W = 600;
const LANE_GAP = 4;

export interface StrataLayoutInput {
  /** 容器宽度（px）。手机：就是画布宽；电脑：只用来换算播放按钮占多宽 */
  width: number;
  isCompact: boolean;
  yearCount: number;
  hasUnknownYear: boolean;
  /** 每条带的作品数，以及最挤的那一格有几件 */
  lanes: { count: number; maxCell: number }[];
}

export interface StrataLayout {
  canvasW: number;
  /** 年份区起点；左边是类型名列（窄屏只剩页边） */
  axisX: number;
  rightPad: number;
  colW: number;
  block: number;
  gap: number;
  fontSize: number;
  /** 类型名放在带上方时的行高；0 = 放在左侧列里 */
  nameRowH: number;
  /** 每条带的位置（相对带区顶部）。top 含类型名那一行，bandTop 才是方块的上沿 */
  lanes: { top: number; bandTop: number; bandH: number }[];
  lanesH: number;
}

/**
 * 哪些年份写字：首尾和每 5 年。列太窄时改成每 10 / 20 / 50 年，跟首尾挤在一起的不写。
 */
export function visibleYearLabels(
  years: readonly number[],
  colW: number,
  fontSize: number
): Set<number> {
  const visible = new Set<number>();
  if (years.length === 0) return visible;
  const first = years[0];
  const last = years[years.length - 1];
  const spacing = (estimateTextWidth('00', fontSize) + 2) / colW;
  const step = [5, 10, 20, 50].find((s) => s >= spacing) ?? 100;
  for (const year of years) {
    if (year % step === 0 && year - first >= spacing && last - year >= spacing) {
      visible.add(year);
    }
  }
  if (last - first >= spacing) visible.add(first);
  visible.add(last);
  return visible;
}

export function layoutStrata({
  width,
  isCompact,
  yearCount,
  hasUnknownYear,
  lanes,
}: StrataLayoutInput): StrataLayout {
  const columns = Math.max(1, yearCount + (hasUnknownYear ? 1 : 0));
  const isNarrow = isCompact && width < NARROW_W;
  const axisX = isNarrow ? 8 : isCompact ? 156 : 164;
  const canvasW = isCompact
    ? width
    : Math.max(DESKTOP_CANVAS_W, axisX + columns * 20 + 28);
  // 电脑右侧留出播放按钮的位置。按钮是固定像素，画布会缩放，所以要换算
  const rightPad = isCompact ? 8 : Math.max(28, playButtonRoom(canvasW, width));
  const fit = Math.floor(((canvasW - axisX - rightPad) / columns) * 10) / 10;
  // 手机上画布不会变宽，也不能横向滚动：年份再多也要全部放进来，宁可方块变小
  const colW = isCompact ? fit : Math.max(14, fit);

  // 一格里并排放几列方块。窄屏每列年份只有十几像素，至少并排两个，否则带会堆得很高
  const isTight = isCompact && colW < 10;
  const gap = isNarrow || isTight ? 1 : 2;
  const perCol = isTight ? 1 : Math.max(isNarrow ? 2 : 1, Math.floor(colW / 10));
  const block = isTight
    ? Math.max(2, Math.floor(colW) - gap)
    : isCompact
      ? Math.max(4, Math.min(10, Math.floor(colW / perCol) - gap))
      : 8;
  const cell = block + gap;

  const maxCount = Math.max(1, ...lanes.map((l) => l.count));
  const nameRowH = isNarrow ? 18 : 0;
  let y = 0;
  const placed = lanes.map(({ count, maxCell }) => {
    // 带高至少要装得下最挤的一格，否则方块会溢出到下一个年份
    const needed = Math.ceil(maxCell / perCol) * cell;
    const bandH = isNarrow
      ? Math.max(cell, needed)
      : Math.max(needed, swimlaneHeight(count, maxCount, isCompact ? 20 : 16, 64));
    const lane = { top: y, bandTop: y + nameRowH, bandH };
    y += nameRowH + bandH + LANE_GAP;
    return lane;
  });

  return {
    canvasW,
    axisX,
    rightPad,
    colW,
    block,
    gap,
    fontSize: isCompact ? 11 : 9,
    nameRowH,
    lanes: placed,
    lanesH: Math.max(0, y - LANE_GAP),
  };
}
