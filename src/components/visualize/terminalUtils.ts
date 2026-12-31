import type {
  VizArtwork,
  VizEdition,
  VizLocation,
} from '@/hooks/queries/useVisualizationData';
import { estimateTextWidth, truncateToWidth } from './svgText';

// ──────────────────────────────────────────────
// 类型
// ──────────────────────────────────────────────

export interface TerminalRow {
  /** edition.id */
  id: string;
  /** artwork.year，原始字符串，如 '2017' / '2014–2015' / null */
  year: string | null;
  /** artwork.type，如 'Installation' / null */
  type: string | null;
  /** edition.inventory_number */
  inventoryNumber: string | null;
  /** 格式化后的版本标签，如 '1/3' / '1/3+AP1' / 'unique' / '#3' */
  editionLabel: string;
  /** edition.status */
  status: string;
  /** 格式化后的位置名称，如 'Tabula Rasa London (London, UK)' / null */
  locationName: string | null;
  /** 格式化后的价格，如 'EUR 4,500' / null */
  priceLabel: string | null;
  /** artwork.id（用于 navigate） */
  artworkId: string;
}

export type GroupBy = 'none' | 'status' | 'year' | 'location';

export interface TerminalGroup {
  key: string;
  rows: TerminalRow[];
}

export interface TerminalStats {
  artworksTotal: number;
  artworksWithEditions: number;
  editionsTotal: number;
  marketsLine: string;
}

// ──────────────────────────────────────────────
// 辅助：版本标签
// ──────────────────────────────────────────────

/**
 * 生成 editionLabel：
 * - unique → 'unique'
 * - ap (edition_type='ap') → '#1' 或 '#N'，或带 total 的 'AP1/2'
 * - numbered 且有 total → '1/3'
 * - numbered 只知道 number → '#1'
 * - 都不知道 → '#?'
 *
 * artwork.edition_total / ap_total 来自 artwork；edition.edition_number 来自 edition。
 */
export function buildEditionLabel(
  edition: Pick<VizEdition, 'edition_type' | 'edition_number'>,
  artwork: Pick<VizArtwork, 'edition_total' | 'ap_total' | 'is_unique'>
): string {
  if (artwork.is_unique || edition.edition_type === 'unique') return 'unique';

  if (edition.edition_type === 'ap') {
    const num = edition.edition_number;
    const total = artwork.ap_total;
    if (num !== null && num !== undefined) {
      if (total !== null && total !== undefined) {
        return `AP${num}/${total}`;
      }
      return `AP${num}`;
    }
    return 'AP';
  }

  // numbered
  const num = edition.edition_number;
  const total = artwork.edition_total;
  if (num !== null && num !== undefined) {
    if (total !== null && total !== undefined) {
      return `${num}/${total}`;
    }
    return `#${num}`;
  }
  return '#?';
}

// ──────────────────────────────────────────────
// 辅助：位置名称
// ──────────────────────────────────────────────

/**
 * 格式化位置名称：
 * - 有 city 且有 country → 'Name (City, Country)'
 * - 只有 city → 'Name (City)'
 * - 只有 country → 'Name (Country)'
 * - 都没有 → 'Name'
 * - location 为 null → null
 */
export function buildLocationName(location: VizLocation | null | undefined): string | null {
  if (!location) return null;
  const parts: string[] = [];
  if (location.city) parts.push(location.city);
  if (location.country) parts.push(location.country);
  const suffix = parts.length > 0 ? ` (${parts.join(', ')})` : '';
  return `${location.name}${suffix}`;
}

// ──────────────────────────────────────────────
// 辅助：价格标签
// ──────────────────────────────────────────────

export function buildPriceLabel(
  price: number | null | undefined,
  currency: string | null | undefined
): string | null {
  if (price === null || price === undefined) return null;
  if (!currency) return null;
  // 格式化数字，千分位逗号
  const formatted = price.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  return `${currency} ${formatted}`;
}

// ──────────────────────────────────────────────
// 辅助：inventory_number 自然排序比较器
// ──────────────────────────────────────────────

/**
 * 自然排序：比较字符串时，数字段按数值排序。
 * 'AAJ-2017-002' < 'AAJ-2017-010'
 */
export function naturalCompare(a: string, b: string): number {
  // 按数字和非数字分段进行比较
  const tokenize = (s: string): Array<string | number> => {
    const parts: Array<string | number> = [];
    const re = /(\d+)|(\D+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s)) !== null) {
      if (m[1] !== undefined) {
        parts.push(Number(m[1]));
      } else {
        parts.push(m[2]);
      }
    }
    return parts;
  };

  const aParts = tokenize(a);
  const bParts = tokenize(b);
  const len = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < len; i++) {
    const ap = aParts[i] ?? '';
    const bp = bParts[i] ?? '';
    if (typeof ap === 'number' && typeof bp === 'number') {
      if (ap !== bp) return ap - bp;
    } else {
      const as = String(ap);
      const bs = String(bp);
      if (as < bs) return -1;
      if (as > bs) return 1;
    }
  }
  return 0;
}

// ──────────────────────────────────────────────
// 主：buildRows
// ──────────────────────────────────────────────

export function buildRows(
  artworks: VizArtwork[],
  editions: VizEdition[],
  locations: VizLocation[]
): TerminalRow[] {
  // 建索引
  const artworkMap = new Map<string, VizArtwork>();
  for (const a of artworks) artworkMap.set(a.id, a);

  const locationMap = new Map<string, VizLocation>();
  for (const l of locations) locationMap.set(l.id, l);

  const rows: TerminalRow[] = editions.map((e) => {
    const artwork = artworkMap.get(e.artwork_id);
    const location = e.location_id ? locationMap.get(e.location_id) : null;

    return {
      id: e.id,
      year: artwork?.year ?? null,
      type: artwork?.type ?? null,
      inventoryNumber: e.inventory_number ?? null,
      editionLabel: artwork
        ? buildEditionLabel(e, artwork)
        : e.edition_number !== null && e.edition_number !== undefined
          ? `#${e.edition_number}`
          : '#?',
      status: e.status,
      locationName: buildLocationName(location ?? null),
      priceLabel: buildPriceLabel(e.sale_price, e.sale_currency),
      artworkId: e.artwork_id,
    };
  });

  // 排序：有 inventory_number 的按自然排序，无的放最后
  rows.sort((a, b) => {
    if (a.inventoryNumber && b.inventoryNumber) {
      return naturalCompare(a.inventoryNumber, b.inventoryNumber);
    }
    if (a.inventoryNumber) return -1;
    if (b.inventoryNumber) return 1;
    return 0;
  });

  return rows;
}

// ──────────────────────────────────────────────
// 主：groupRows
// ──────────────────────────────────────────────

export function groupRows(
  rows: TerminalRow[],
  by: GroupBy
): TerminalGroup[] {
  if (by === 'none') {
    return [{ key: 'all', rows: [...rows] }];
  }

  const buckets = new Map<string, TerminalRow[]>();

  for (const row of rows) {
    let key: string;
    if (by === 'status') {
      key = row.status;
    } else if (by === 'year') {
      key = row.year ?? '─';
    } else {
      // location
      key = row.locationName ?? '─';
    }
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(row);
  }

  // 将桶转换为数组，每组内行已经是自然排序的（buildRows 结果保持顺序）
  // 组之间按 key 排序（status 按字典序，year 按自然排序，location 按字典序）
  const groups: TerminalGroup[] = Array.from(buckets.entries()).map(
    ([key, groupRows]) => ({ key, rows: groupRows })
  );

  if (by === 'year') {
    // year 自然排序，─ 放最后
    groups.sort((a, b) => {
      if (a.key === '─' && b.key === '─') return 0;
      if (a.key === '─') return 1;
      if (b.key === '─') return -1;
      return naturalCompare(a.key, b.key);
    });
  } else {
    // status / location 字典序，─ 放最后
    groups.sort((a, b) => {
      if (a.key === '─' && b.key === '─') return 0;
      if (a.key === '─') return 1;
      if (b.key === '─') return -1;
      return a.key.localeCompare(b.key);
    });
  }

  return groups;
}

// ──────────────────────────────────────────────
// 主：computeStats
// ──────────────────────────────────────────────

export function computeStats(
  rows: TerminalRow[],
  artworksTotal: number
): TerminalStats {
  // artworkId 去重
  const artworkIdsWithEditions = new Set(rows.map((r) => r.artworkId));

  // 货币统计：count
  const currencyCount = new Map<string, number>();
  for (const row of rows) {
    if (!row.priceLabel) continue;
    const currency = row.priceLabel.split(' ')[0];
    currencyCount.set(currency, (currencyCount.get(currency) ?? 0) + 1);
  }

  // 按 count desc 排序
  const sorted = Array.from(currencyCount.entries()).sort((a, b) => b[1] - a[1]);
  const marketsLine =
    sorted.length > 0
      ? sorted.map(([cur, cnt]) => `${cur} ${cnt}`).join(' / ')
      : '─';

  return {
    artworksTotal,
    artworksWithEditions: artworkIdsWithEditions.size,
    editionsTotal: rows.length,
    marketsLine,
  };
}

// ──────────────────────────────────────────────
// 排版：等宽字符网格
// ──────────────────────────────────────────────

export type TerminalColumn =
  | 'year'
  | 'type'
  | 'inv'
  | 'edition'
  | 'status'
  | 'location'
  | 'price';

/**
 * 可见的列名。两种语言都用英文：数据本身（in_studio、AAJ-…）就是英文，而一个汉字
 * 不等于两个等宽字符，中文列名会让后面每一列都对不齐。读屏用的列名仍走 i18n。
 */
export const TERMINAL_HEADER: Record<TerminalColumn, string> = {
  year: 'year',
  type: 'type',
  inv: 'inv',
  edition: 'ed',
  status: 'status',
  location: 'location',
  price: 'price',
};

const MISSING = '─';

/** 一行里各列要显示的文字；缺失的显示 ─，不藏 */
export function rowCells(row: TerminalRow): Record<TerminalColumn, string> {
  return {
    year: row.year || MISSING,
    type: row.type || MISSING,
    inv: row.inventoryNumber || MISSING,
    edition: row.editionLabel || MISSING,
    status: row.status || MISSING,
    location: row.locationName || MISSING,
    price: row.priceLabel || MISSING,
  };
}

export interface TerminalCell {
  column: TerminalColumn;
  /** 占几个等宽字符 */
  width: number;
  /** 靠右对齐：价格，和叠在它下面的类型 */
  alignEnd?: boolean;
}

export interface TerminalLayout {
  /** 每条记录占几行，每行有哪些列 */
  lines: TerminalCell[][];
  /** 列间空几个字符 */
  gap: number;
  /** 整张表宽几个字符 */
  width: number;
  /** 连两行都放不下，要横向滚动 */
  overflows: boolean;
}

const ONE_LINE: TerminalColumn[] = [
  'year',
  'type',
  'inv',
  'edition',
  'status',
  'location',
  'price',
];
/** 一行时位置列最窄能压到几个字符；再窄就拆成两行 */
const MIN_LOCATION = 30;

/**
 * 决定一条记录排成一行还是两行。列宽取实际最长的值；差一点放不下时先压缩位置列。
 *
 * `available` = 容器放得下几个字符；null = 还没量到，按一行排。
 * 7 列一行放不下时拆成两行，而不是横向滚动：滚动条在手机上看不见，外屏上会以为
 * 只有前 4 列。
 */
export function layoutTerminal(
  rows: TerminalRow[],
  available: number | null
): TerminalLayout {
  const natural = Object.fromEntries(
    ONE_LINE.map((c) => [c, TERMINAL_HEADER[c].length])
  ) as Record<TerminalColumn, number>;
  for (const row of rows) {
    const cells = rowCells(row);
    for (const c of ONE_LINE) natural[c] = Math.max(natural[c], columnsOf(cells[c]));
  }

  const oneLine =
    ONE_LINE.reduce((sum, c) => sum + natural[c], 0) + 2 * (ONE_LINE.length - 1);
  const limit = available ?? oneLine;
  const excess = Math.max(0, oneLine - limit);
  if (excess === 0 || natural.location - excess >= MIN_LOCATION) {
    natural.location -= excess;
    return {
      lines: [
        ONE_LINE.map((column) => ({
          column,
          width: natural[column],
          alignEnd: column === 'price',
        })),
      ],
      gap: 2,
      width: oneLine - excess,
      overflows: false,
    };
  }

  // 两行共用同一组列边，上下对得齐：
  //   inv    status   ed          price
  //   location…       year         type
  // 位置最长，占编号加状态两列的宽度；年份和版数都短，叠在一起；类型在价格下面，一样靠右。
  const a = natural.inv;
  let b = natural.status;
  const tail = Math.max(natural.price, natural.type);
  // 5 = 年份是「2014–2015」这种区间、又没有空位时，至少看得清开头那一年（2014…）
  const edition = Math.max(natural.edition, Math.min(natural.year, 5));
  const gap =
    a + b + Math.max(edition, natural.year) + tail + 2 * 3 <= limit ? 2 : 1;
  // 一件作品的年份写得长，不能让所有行的类型跟着被截断：类型放得下之后还有空位才加宽
  const room = limit - a - b - tail - gap * 3;
  const c = Math.max(edition, Math.min(natural.year, room));
  // 屏幕宽一些时，多出来的先给位置，直到最长的也不用截断；再多才留在价格左边
  const spare = limit - a - b - c - tail - gap * 3;
  b += Math.max(0, Math.min(spare, natural.location - a - gap - b));
  // 价格一定放得下；还差几个字符（360px 的手机）就截断类型
  const width = Math.max(limit, a + b + c + natural.price + gap * 3);
  const d = width - a - b - c - gap * 3;
  return {
    lines: [
      [
        { column: 'inv', width: a },
        { column: 'status', width: b },
        { column: 'edition', width: c },
        { column: 'price', width: d, alignEnd: true },
      ],
      [
        { column: 'location', width: a + gap + b },
        { column: 'year', width: c },
        { column: 'type', width: d, alignEnd: true },
      ],
    ],
    gap,
    width,
    overflows: width > limit,
  };
}

/** 一个值占几个等宽字符。汉字比西文宽（11px 比 6.6px），按字数算会挤出表格 */
export function columnsOf(text: string): number {
  return Math.ceil(estimateTextWidth(text, 1) / 0.6 - 1e-6);
}

/** 截到 `width` 个字符宽，超出的部分换成 … */
export function fitColumns(text: string, width: number): string {
  return columnsOf(text) <= width ? text : truncateToWidth(text, width * 0.6 + 1e-6, 1);
}

export interface FittedCell {
  /** 截断并补好空格的文字 */
  text: string;
  width: number;
  /** 含汉字：补整数个空格凑不齐列宽，要用固定宽度的盒子装 */
  wide: boolean;
}

/** 按排版把一条记录排好：每行有哪些格子，格子里是补齐了空格的文字 */
export function fitRecord(
  cells: Record<TerminalColumn, string>,
  { lines }: TerminalLayout
): FittedCell[][] {
  return lines.map((line) =>
    line.map(({ column, width, alignEnd }) => {
      const value = fitColumns(cells[column], width);
      const used = columnsOf(value);
      const pad = ' '.repeat(Math.max(0, width - used));
      return {
        text: alignEnd ? pad + value : value + pad,
        width,
        wide: used !== [...value].length,
      };
    })
  );
}
