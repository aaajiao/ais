import type { VizEdition } from '@/hooks/queries/useVisualizationData';
import { playButtonRoom } from './timelineLayout';

export interface CurrencyGroup {
  currency: string;
  sales: VizEdition[];
}

export interface CurrencyStats {
  count: number;
  sum: number;
  median: number;
  max: number;
  min: number;
}

// 只保留 sold + 有正价格 + 有货币的版本，按交易数降序分组。
export function groupEditionsByCurrency(editions: VizEdition[]): CurrencyGroup[] {
  const map = new Map<string, VizEdition[]>();
  for (const ed of editions) {
    if (ed.status !== 'sold') continue;
    const price = Number(ed.sale_price);
    if (!price || price <= 0) continue;
    const currency = ed.sale_currency;
    if (!currency) continue;
    if (!map.has(currency)) map.set(currency, []);
    map.get(currency)!.push(ed);
  }
  return Array.from(map.entries())
    .sort((a, b) => b[1].length - a[1].length)
    .map(([currency, sales]) => ({ currency, sales }));
}

export function computeCurrencyStats(sales: VizEdition[]): CurrencyStats {
  const prices = sales.map((s) => Number(s.sale_price)).sort((a, b) => a - b);
  const count = prices.length;
  if (count === 0) return { count: 0, sum: 0, median: 0, max: 0, min: 0 };
  const sum = prices.reduce((a, b) => a + b, 0);
  const mid = Math.floor(count / 2);
  const median = count % 2 === 0 ? (prices[mid - 1] + prices[mid]) / 2 : prices[mid];
  return { count, sum, median, max: prices[count - 1], min: prices[0] };
}

// 每列独立 scale：圆的大小只代表该货币列内的相对值。
// 原因：CNY ¥50,000 ≈ USD $7,000 按汇率折算几乎同价，但若用全局 scale，
// CNY 圆会因数字大而比 USD 大一倍，误导观众认为"中国市场价格更高"。
// 独立 scale 让每列内部的相对差异清晰可读，列间比较依靠 stat 文字。
const MIN_R = 4;
const MAX_R = 18;

export function priceToRadius(
  price: number,
  minPrice: number,
  maxPrice: number,
  maxR = MAX_R
): number {
  const middle = (MIN_R + maxR) / 2;
  if (minPrice === maxPrice) return middle;
  const logMin = Math.log1p(minPrice);
  const logMax = Math.log1p(maxPrice);
  if (logMin === logMax) return middle;
  const t = (Math.log1p(price) - logMin) / (logMax - logMin);
  return MIN_R + t * (maxR - MIN_R);
}

// ─── spreadDots ─────────────────────────────────────────────────────────────
// 纵向是成交日，不能动；横向没有含义，用来把同一时期的圆错开。
// 大圆先放，每个圆从自己的固定起点（按 id 算，刷新不跳）往右找第一个不碰别人的位置，
// 找不到就放在空隙最大的地方。返回顺序 = 放置顺序（大 → 小），小圆后画，不会被盖住。

const SPREAD_STEPS = 24;

export function spreadDots<T extends { id: string; y: number; r: number }>(
  dots: readonly T[],
  left: number,
  right: number
): (T & { x: number })[] {
  const placed: (T & { x: number })[] = [];
  const order = [...dots].sort((a, b) => b.r - a.r || (a.id < b.id ? -1 : 1));
  for (const dot of order) {
    const range = Math.max(0, right - left - dot.r * 2);
    const start = stableUnit(dot.id);
    let best = left + dot.r;
    let bestGap = -Infinity;
    for (let i = 0; i < SPREAD_STEPS; i++) {
      const x = left + dot.r + ((start + i / SPREAD_STEPS) % 1) * range;
      const gap = Math.min(
        Infinity,
        ...placed.map((p) => Math.hypot(p.x - x, p.y - dot.y) - p.r - dot.r)
      );
      if (gap > bestGap) {
        best = x;
        bestGap = gap;
      }
      if (gap >= 1) break;
    }
    placed.push({ ...dot, x: best });
  }
  return placed;
}

/** id → 稳定的 0..1。FNV-1a + 末尾打散：相近的 id 也要分得开 */
function stableUnit(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  }
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
}

// ─── layoutMarkets ──────────────────────────────────────────────────────────

/** 时间轴触控区两端多出来的宽度：▼ 停在尽头时，外侧那一半也要按得住 */
export const RIBBON_OVERHANG = 8;

export interface MarketsLayout {
  canvasW: number;
  padX: number;
  colW: number;
  /** 列内左右留白，圆不贴列边 */
  colPadX: number;
  maxR: number;
  fontSize: number;
  ribbonTop: number;
  ribbonH: number;
  axisW: number;
  /** 货币代码那一行的顶 */
  headerTop: number;
  panelTop: number;
  panelH: number;
  /** 数字行 + 列分隔线的底 */
  panelEnd: number;
  noPriceTop: number;
  noPriceLabelY: number;
  noPriceDotY: number;
  noPriceDotR: number;
  /** 缺价圆点从哪里开始排（左边留给文字） */
  noPriceLeft: number;
  canvasH: number;
}

/**
 * 画布尺寸。
 *
 * - 手机：画布宽 = 屏幕上量到的宽，1 单位 = 1px，字号和触控区都是真实大小；
 *   件数 / 中位 / 总额不画在图里（另有 HTML 表）。列再多也不横向滚动。
 * - 电脑：固定 800 单位，整体缩放到容器宽；每列不窄于 120。
 */
export function layoutMarkets(opts: {
  width: number;
  isCompact: boolean;
  /** 矮横屏：主面板压低，让时间轴和图同屏 */
  isShort: boolean;
  currencyCount: number;
  hasRibbon: boolean;
  hasNoPrice: boolean;
}): MarketsLayout {
  const { width, isCompact, isShort, currencyCount, hasRibbon, hasNoPrice } = opts;
  const padX = isCompact ? 8 : 16;
  const canvasW = isCompact ? width : Math.max(800, padX * 2 + 120 * currencyCount);
  const colW = currencyCount > 0 ? (canvasW - padX * 2) / currencyCount : 0;
  // 电脑上播放按钮叠在时间轴右边，按钮是固定像素，画布会缩放。再让出标记的一半，
  // 停在"最新"时不会压在按钮下面
  const axisRight = isCompact
    ? padX
    : Math.max(32, playButtonRoom(canvasW, width) + RIBBON_OVERHANG);
  const ribbonTop = isCompact ? 2 : 8;
  const ribbonH = 44;
  const headerTop = ribbonTop + (hasRibbon ? ribbonH + 8 : 0);
  const panelTop = headerTop + (isCompact ? 24 : 32);
  const panelH = currencyCount === 0 ? 0 : !isCompact ? 360 : isShort ? 220 : 320;
  const panelEnd = panelTop + panelH + (isCompact ? 8 : 56);
  const noPriceTop = panelEnd + (isCompact ? 0 : 8);
  const noPriceH = isCompact ? 48 : 28;
  return {
    canvasW,
    padX,
    colW,
    colPadX: isCompact ? 4 : 24,
    maxR: isCompact ? Math.min(14, Math.max(MIN_R, colW / 2 - 4)) : MAX_R,
    fontSize: isCompact ? 11 : 9,
    ribbonTop,
    ribbonH,
    axisW: canvasW - padX - axisRight,
    headerTop,
    panelTop,
    panelH,
    panelEnd,
    noPriceTop,
    noPriceLabelY: noPriceTop + (isCompact ? 14 : 12),
    noPriceDotY: noPriceTop + (isCompact ? 32 : 14),
    noPriceDotR: isCompact ? 5 : 4,
    noPriceLeft: padX + (isCompact ? 0 : 160),
    canvasH: hasNoPrice ? noPriceTop + noPriceH : panelEnd,
  };
}

// ─── filterSalesByDateCutoff ────────────────────────────────────────────────
// 给定 cutoff ISO date 字符串（`YYYY-MM-DD`），返回 sale_date <= cutoff 的 sold edition。
// sale_date 缺失 / 无法解析的 edition 视为不在范围内（保守，不显示）。
// Markets 播头只过滤 sold + 有 sale_date 的数据，与 groupEditionsByCurrency 的过滤维度独立。
export function filterSalesByDateCutoff(
  editions: VizEdition[],
  cutoffISODate: string
): VizEdition[] {
  const cutoffTs = new Date(cutoffISODate).getTime();
  if (!Number.isFinite(cutoffTs)) return editions;
  return editions.filter((ed) => {
    if (!ed.sale_date) return false;
    const ts = new Date(ed.sale_date).getTime();
    return Number.isFinite(ts) && ts <= cutoffTs;
  });
}

// ─── 缺价已售（M2 缺失数据态）──────────────────────────────────────────────
// 当前 groupEditionsByCurrency 会把无 sale_price 的 sold edition silent drop。
// 这条 util 反向暴露这部分：sold 但 sale_price 无效（null / 0 / 负）→ "未记录价格"。
// 不要求 currency 有效——sold 没价格的 edition 本身就没货币意义；视觉上铺一条独立横条。
export function getSalesWithoutPrice(editions: VizEdition[]): VizEdition[] {
  return editions.filter((ed) => {
    if (ed.status !== 'sold') return false;
    const price = Number(ed.sale_price);
    if (Number.isFinite(price) && price > 0) return false;
    return true;
  });
}

// y 轴是 sale_date 时间轴（顶部 = 最新，底部 = 最早）。
// 没有 sale_date 的版本用 created_at fallback，还没有则居中。
export function priceToY(
  saleDate: string | null,
  edition: VizEdition,
  dateRange: { min: Date; max: Date },
  panelHeight: number
): number {
  const rawDate = saleDate ?? edition.created_at;
  if (!rawDate) return panelHeight / 2;
  const ts = new Date(rawDate).getTime();
  const minTs = dateRange.min.getTime();
  const maxTs = dateRange.max.getTime();
  if (minTs === maxTs) return panelHeight / 2;
  const t = (ts - minTs) / (maxTs - minTs);
  // t=1（最新）→ y=0（顶部）；t=0（最早）→ y=panelHeight（底部）
  return panelHeight * (1 - t);
}

// ─── Activity histogram（M1.5 优化）─────────────────────────────────────────
// Markets ribbon 用 histogram 表达"市场活跃节奏"——bin 高 = 该时段交易笔数。
// Strata 的"地层切片"语义在 Markets 不成立（X 轴是货币 nominal，时间跟空间正交），
// 所以 Markets 改用"活动密度直方图"，跟 Strata 视觉不同步。

export type ActivityBinKind = 'year' | 'month';

export interface ActivityBin {
  /** Bin start ISO date (inclusive)，用于 x 轴定位与 cutoff 比较 */
  startISO: string;
  /** 显示 label：'2024' 或 '2024-03' */
  label: string;
  /** 该 bin 内的 sale_date 数 */
  count: number;
}

export interface ActivityHistogram {
  bins: ActivityBin[];
  kind: ActivityBinKind;
  /** 全数据起始日 ISO（用于连续时间轴定位 marker） */
  minISO: string;
  /** 全数据终止日 ISO */
  maxISO: string;
  /** 任意 bin 的最大 count（用于 bar 高度归一化） */
  maxCount: number;
}

/** ISO 'YYYY-MM-DD' → 年（整数）。直接 slice 避免 timezone 漂移。 */
function isoYear(d: string): number {
  return Number(d.slice(0, 4));
}

/** ISO → 月（1-12） */
function isoMonth(d: string): number {
  return Number(d.slice(5, 7));
}

/** 给定 sale_date 数组，按年或月分桶，返回连续时间轴的 histogram（含空 bin）。 */
export function buildActivityHistogram(saleDates: string[]): ActivityHistogram | null {
  const valid = saleDates.filter((d) => d && /^\d{4}-\d{2}-\d{2}/.test(d));
  if (valid.length === 0) return null;
  const sorted = [...valid].sort();
  const minISO = sorted[0];
  const maxISO = sorted[sorted.length - 1];
  const minY = isoYear(minISO);
  const maxY = isoYear(maxISO);
  const yearSpan = maxY - minY;

  // 跨度 ≥ 5 年 → 按年分桶（避免月桶太多挤）；否则按月分桶
  const kind: ActivityBinKind = yearSpan >= 5 ? 'year' : 'month';

  const bins: ActivityBin[] = [];
  if (kind === 'year') {
    for (let y = minY; y <= maxY; y++) {
      bins.push({ startISO: `${y}-01-01`, label: String(y), count: 0 });
    }
    for (const d of sorted) {
      const idx = isoYear(d) - minY;
      bins[idx].count++;
    }
  } else {
    // month bins：从 minY-minM 起到 maxY-maxM
    const minM = isoMonth(minISO);
    const maxM = isoMonth(maxISO);
    let y = minY;
    let m = minM;
    while (y < maxY || (y === maxY && m <= maxM)) {
      const mm = String(m).padStart(2, '0');
      bins.push({ startISO: `${y}-${mm}-01`, label: `${y}-${mm}`, count: 0 });
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
    }
    for (const d of sorted) {
      const dy = isoYear(d);
      const dm = isoMonth(d);
      const idx = (dy - minY) * 12 + (dm - minM);
      if (idx >= 0 && idx < bins.length) bins[idx].count++;
    }
  }

  let maxCount = 0;
  for (const b of bins) if (b.count > maxCount) maxCount = b.count;

  return { bins, kind, minISO, maxISO, maxCount };
}
