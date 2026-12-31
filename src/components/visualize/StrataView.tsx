import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useElementSize } from '@/hooks/useElementSize';
import { useHistoryState } from '@/hooks/useHistoryState';
import { useIsCompact } from '@/hooks/useMediaQuery';
import type {
  VizArtwork,
  VizEdition,
  VizHistory,
} from '@/hooks/queries/useVisualizationData';
import {
  buildHistoryMonthBuckets,
  buildHistoryDensityYear,
  buildSwimlanes,
  layoutStrata,
  stackPositionFor,
  getArtworkOwnershipState,
  parseYearAnchor,
  buildLaneStats,
  visibleYearLabels,
  type ArtworkOwnershipState,
  type LaneStats,
} from './strataUtils';
import { STRATA_DOT_PATTERN_ID, StrataBlock } from './StrataBlock';
import StrataTimelineRibbon from './StrataTimelineRibbon';
import { TimelinePlayButton } from './TimelinePlayButton';
import { useTimelineCutoff } from './useTimelineCutoff';
import { DockRow, InfoDock } from './InfoDock';
import { Legend } from './Legend';
import {
  HeldGlyph,
  ExternalGlyph,
  DepartedGlyph,
  DegenerateGlyph,
  UnknownYearGlyph,
} from './legendGlyphs';
import { estimateTextWidth, truncateToWidth } from './svgText';
import { useRevealAboveDock } from './useRevealAboveDock';
import { TAP_SLOP, useTouchTap } from './useTouchTap';
import { ViewDescription, ViewHeader } from './ViewHeader';

interface Props {
  artworks: VizArtwork[];
  editions?: VizEdition[];
  history: VizHistory[];
  /** 跨视图选中的 artwork id；选中作品的方块加虚线框 */
  selectedArtworkId?: string | null;
  /** 跨视图同步的回调。Strata 目前只接收选中、不发起，保留以统一四个 view 的签名 */
  onArtworkSelect?: (artworkId: string | null) => void;
}

/** 钉住一条带，或（手机）选中一格：某类型在某一年的全部作品。year 为 null = 缺年份 */
type Selection =
  | { kind: 'lane'; type: string }
  | { kind: 'cell'; type: string; year: number | null };

const selectionKey = (s: Selection | null) =>
  s && (s.kind === 'lane' ? `lane:${s.type}` : `cell:${s.type}:${s.year}`);

interface Cell {
  type: string;
  year: number | null;
  laneIdx: number;
  artworks: VizArtwork[];
  /** 每件作品的方块左上角 */
  blocks: { x: number; y: number }[];
  /** 整格的外框 */
  box: { x: number; y: number; w: number; h: number };
}

const HISTORY_H = 30;     // 档案录入直方图
const YEAR_LABEL_H = 20;  // 底部年份行
const BOTTOM_PAD = 8;
const RIBBON_GAP = 8;
const MONO = 'ui-monospace, monospace';

// ─── 方块状态 → Tailwind className ────────────────────────────────────────────
// 用 Tailwind opacity 而非 SVG `fillOpacity` attribute，这样 dark 模式可以单独提暗。
// `hover:opacity-100` 由 Tailwind 默认 gated 在 `@media (hover: hover)` 下，触屏不触发。
const BLOCK_DEFAULT_CLS = 'opacity-[0.65] dark:opacity-[0.8] hover:opacity-100';
const BLOCK_FOCUSED_CLS = 'opacity-100';
const BLOCK_OTHER_LANE_CLS = 'opacity-[0.3] dark:opacity-[0.4]';
// 播头之后的"未来"方块：保留鬼影，0.15 让形状仍可见但不抢视觉重心
const BLOCK_FUTURE_CLS = 'opacity-[0.15] dark:opacity-[0.2]';

const HELD: ArtworkOwnershipState = { bucket: 'held', isDegenerate: false };

export default function StrataView({
  artworks,
  editions = [],
  history,
  selectedArtworkId = null,
}: Props) {
  const { t } = useTranslation('visualize');
  const navigate = useNavigate();
  const isCompact = useIsCompact();
  const [measureRef, measured] = useElementSize<HTMLDivElement>();
  const { pointerProps, isTouch, isTouchTap, tapPoint } = useTouchTap(isCompact);

  const [hoveredArtwork, setHoveredArtwork] = useState<VizArtwork | null>(null);
  const [hoveredYear, setHoveredYear] = useState<number | null>(null);
  const [hoveredLane, setHoveredLane] = useState<string | null>(null);
  const [selection, setSelection] = useHistoryState<Selection | null>(
    'strata.selection',
    null
  );
  const [dockSide, setDockSide] = useState<'left' | 'right'>('right');
  const pinnedLane = selection?.kind === 'lane' ? selection.type : null;
  const selectedCell = selection?.kind === 'cell' ? selection : null;
  // hover 仍然工作，被 pin 时 pin 占主
  const effectiveLane = pinnedLane ?? hoveredLane;
  const toggle = (next: Selection) =>
    setSelection((prev) =>
      selectionKey(prev) === selectionKey(next) ? null : next
    );

  // ─── 数据变换 ──────────────────────────────────────────────────────────────
  const { swimlanes, yearRange } = useMemo(
    () => buildSwimlanes(artworks),
    [artworks]
  );
  const historyMonths = useMemo(
    () => buildHistoryMonthBuckets(history),
    [history]
  );
  // 历史记录最密集的那一年；没有历史时为 null，下面的注释不渲染
  const historyDensity = useMemo(
    () => buildHistoryDensityYear(history),
    [history]
  );
  // 一次性算好，避免每个方块重复扫 editions。空 editions 时所有作品 fallback held。
  const ownershipMap = useMemo(
    () => new Map(artworks.map((a) => [a.id, getArtworkOwnershipState(a, editions)])),
    [artworks, editions]
  );
  const laneStatsMap = useMemo(
    () => buildLaneStats(swimlanes, ownershipMap, editions),
    [swimlanes, ownershipMap, editions]
  );
  /** 每条带里按年份分格；null = 缺年份，画在年表右侧单独一列 */
  const laneCells = useMemo(
    () =>
      swimlanes.map((sl) => {
        const byYear = new Map<number | null, VizArtwork[]>();
        for (const a of sl.artworks) {
          const year = parseYearAnchor(a.year);
          byYear.set(year, [...(byYear.get(year) ?? []), a]);
        }
        return byYear;
      }),
    [swimlanes]
  );
  const hasUnknownYear = laneCells.some((c) => c.has(null));

  // ─── 时间播头 ──────────────────────────────────────────────────────────────
  const timeline = useTimelineCutoff(yearRange);
  // 只有一年时没有可拖的，不渲染 ribbon，其余元素位置不变
  const showRibbon = yearRange.length > 1;

  // ─── 排版 ──────────────────────────────────────────────────────────────────
  const layout = useMemo(
    () =>
      layoutStrata({
        width: measured.width || (isCompact ? 360 : 1200),
        isCompact,
        yearCount: yearRange.length,
        hasUnknownYear,
        lanes: laneCells.map((cells, i) => ({
          count: swimlanes[i].count,
          maxCell: Math.max(...Array.from(cells.values(), (c) => c.length)),
        })),
      }),
    [measured.width, isCompact, yearRange, hasUnknownYear, laneCells, swimlanes]
  );
  const { canvasW, axisX, rightPad, colW, block, gap, fontSize, nameRowH, lanesH } =
    layout;
  // 手机上整条 ribbon 都是触控区，至少 44px
  const ribbonH = isCompact ? 44 : 32;
  const topPad = isCompact ? 2 : 12;
  const ribbonOffset = showRibbon ? ribbonH + RIBBON_GAP : 0;
  const historyGap = isCompact ? 12 : 24;
  const historyTop = topPad + ribbonOffset;
  const laneAreaTop = historyTop + HISTORY_H + historyGap;
  const totalH = laneAreaTop + lanesH + YEAR_LABEL_H + BOTTOM_PAD;
  const unknownColX = axisX + yearRange.length * colW;

  const cells = useMemo<Cell[]>(() => {
    const step = block + gap;
    return laneCells.flatMap((byYear, laneIdx) => {
      const { bandTop, bandH } = layout.lanes[laneIdx];
      return Array.from(byYear, ([year, items]) => {
        const colIdx = year === null ? yearRange.length : year - yearRange[0];
        const bottom = laneAreaTop + bandTop + bandH;
        // 从带底往上堆，堆满一列再往右；整堆在年份列里居中，跟时间轴的刻度对齐
        const stack = stackPositionFor(items.length, block, gap, bandH);
        const width = (Math.max(...stack.map((p) => p.col)) + 1) * step - gap;
        const left = axisX + colIdx * colW + (colW - width) / 2;
        const blocks = stack.map((p) => ({
          x: left + p.col * step,
          y: bottom - (p.row + 1) * step + gap,
        }));
        const top = Math.min(...blocks.map((b) => b.y));
        return {
          type: swimlanes[laneIdx].type,
          year,
          laneIdx,
          artworks: items,
          blocks,
          box: { x: left, y: top, w: width, h: bottom - top },
        };
      });
    });
  }, [laneCells, layout, swimlanes, yearRange, axisX, colW, block, gap, laneAreaTop]);

  const rootRef = useRevealAboveDock(selectionKey(selection), (root) =>
    root.querySelector('[data-strata-selection]')
  );

  // ─── 空状态 ────────────────────────────────────────────────────────────────
  if (swimlanes.length === 0) {
    return (
      <div className="py-24 text-center text-muted-foreground text-sm">
        {t('empty')}
      </div>
    );
  }

  const titleOf = (a: VizArtwork) => a.title_en || a.title_cn;
  // 防御：id 缺失就不 navigate（DB 保证 NOT NULL，但 schema 类型仍是可空）
  const openArtwork = (a: VizArtwork) => {
    if (a.id) navigate(`/artworks/${a.id}`);
  };
  /** 名字太长时截断名字，件数留着 */
  const laneName = (laneIdx: number) => {
    const { displayLabel, count } = swimlanes[laneIdx];
    const suffix = ` · ${count}`;
    const room = (nameRowH > 0 ? canvasW - axisX - rightPad : axisX - 12) -
      estimateTextWidth(suffix, fontSize);
    return truncateToWidth(displayLabel, room, fontSize) + suffix;
  };

  /**
   * 手指点：方块只有几像素，不要求点中某一块。找最近的一格，把这一年这一类的作品列出来；
   * 点类型名或空白处是看这一类的概况。
   */
  const handleSurfaceClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!isTouchTap()) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const scale = rect.width > 0 ? canvasW / rect.width : 1;
    const tap = tapPoint(e.currentTarget);
    const x = tap.x * scale;
    const y = tap.y * scale;
    if (y < laneAreaTop - historyGap / 2) return; // 时间轴和录入直方图
    // 混用鼠标时，之前指着的那一件会盖住刚点中的内容
    setHoveredArtwork(null);
    setHoveredYear(null);
    setHoveredLane(null);
    setDockSide(x < canvasW / 2 ? 'right' : 'left');

    const laneIdx = layout.lanes.findIndex(
      (l) => y < laneAreaTop + l.bandTop + l.bandH + 2
    );
    if (laneIdx >= 0) {
      const onName =
        nameRowH > 0
          ? y < laneAreaTop + layout.lanes[laneIdx].bandTop &&
            x < axisX + estimateTextWidth(laneName(laneIdx), fontSize) + 12
          : x < axisX;
      if (onName) {
        toggle({ kind: 'lane', type: swimlanes[laneIdx].type });
        return;
      }
    }
    let nearest: Cell | null = null;
    let nearestDistance = TAP_SLOP * scale;
    for (const cell of cells) {
      const { box } = cell;
      const dx = Math.max(box.x - x, 0, x - box.x - box.w);
      const dy = Math.max(box.y - y, 0, y - box.y - box.h);
      const distance = Math.hypot(dx, dy);
      if (distance < nearestDistance) {
        nearest = cell;
        nearestDistance = distance;
      }
    }
    if (nearest) toggle({ kind: 'cell', type: nearest.type, year: nearest.year });
    else if (laneIdx >= 0) toggle({ kind: 'lane', type: swimlanes[laneIdx].type });
    else setSelection(null);
  };

  const renderCell = (cell: Cell) => {
    const isCellSelected =
      selectedCell?.type === cell.type && selectedCell.year === cell.year;
    const isFuture =
      cell.year !== null && timeline.cutoff !== null && cell.year > timeline.cutoff;
    // 优先级：播头之后 > 选中的格 > 聚焦的带 > 其他带 > 默认。缺年份的列不受时间和带影响
    const stateCls = isFuture
      ? BLOCK_FUTURE_CLS
      : isCellSelected
        ? BLOCK_FOCUSED_CLS
        : cell.year === null || effectiveLane === null
          ? BLOCK_DEFAULT_CLS
          : effectiveLane === cell.type
            ? BLOCK_FOCUSED_CLS
            : BLOCK_OTHER_LANE_CLS;
    const { displayLabel } = swimlanes[cell.laneIdx];
    return (
      <g key={`${cell.type}-${cell.year}`}>
        {isCellSelected && (
          <rect
            data-strata-selection
            x={cell.box.x - 2.5}
            y={cell.box.y - 2.5}
            width={cell.box.w + 5}
            height={cell.box.h + 5}
            fill="none"
            className="stroke-foreground pointer-events-none"
            strokeWidth={1.5}
          />
        )}
        {cell.artworks.map((a, i) => (
          <StrataBlock
            key={a.id ?? i}
            artwork={a}
            x={cell.blocks[i].x}
            y={cell.blocks[i].y}
            size={block}
            ownership={ownershipMap.get(a.id) ?? HELD}
            stateCls={stateCls}
            isUnknownYear={cell.year === null}
            isSelected={selectedArtworkId !== null && a.id === selectedArtworkId}
            ariaLabel={t('strata.aria.blockLabel', {
              type: displayLabel,
              year: cell.year ?? '?',
              title: titleOf(a) || t('strata.aria.untitled'),
            })}
            onHover={(hovered) => {
              if (hovered && isTouch()) return;
              setHoveredArtwork(hovered);
              setHoveredYear(hovered ? cell.year : null);
            }}
            onActivate={openArtwork}
            isTouchTap={isTouchTap}
          />
        ))}
      </g>
    );
  };

  const yearLabels = visibleYearLabels(yearRange, colW, fontSize);

  const playButton = showRibbon && (
    <TimelinePlayButton
      playing={timeline.playing}
      onToggle={timeline.togglePlay}
      isCompact={isCompact}
    />
  );

  const chart = (
    <div key="chart" className="relative border border-border">
      {/* 播放按钮和时间轴都排在前面：键盘用户不用先走完所有方块 */}
      {!isCompact && playButton}
      <div ref={measureRef}>
        <svg
          viewBox={`0 0 ${canvasW} ${totalH}`}
          className="block w-full select-none [-webkit-tap-highlight-color:transparent]"
          // 横向拖给时间轴，竖向留给页面。必须写在 svg 根上，写在内部图形上 WebKit 不认
          style={{ touchAction: 'pan-y pinch-zoom' }}
          preserveAspectRatio="xMinYMin meet"
          role="img"
          aria-label={t('strata.heading')}
          {...pointerProps}
          onClick={handleSurfaceClick}
        >
          {/* external 状态的点阵。currentColor 让 dark mode 自动适配 */}
          <defs>
            <pattern
              id={STRATA_DOT_PATTERN_ID}
              patternUnits="userSpaceOnUse"
              width="3"
              height="3"
            >
              <circle cx="1" cy="1" r="0.7" fill="currentColor" />
            </pattern>
          </defs>

          {/* ─── 时间播头 ────────────────────────────────────────────── */}
          {showRibbon && timeline.cutoff !== null && (
            <StrataTimelineRibbon
              years={yearRange}
              currentYear={timeline.cutoff}
              onYearChange={timeline.preview}
              onYearCommit={timeline.commit}
              onYearCancel={timeline.cancel}
              onPlayStep={timeline.advance}
              playing={timeline.playing}
              onPlayComplete={timeline.completePlay}
              xOffset={axisX}
              // 跟下方年份列严格对齐，虚线才能正中落在 cutoff 那一列
              axisWidth={yearRange.length * colW}
              yTop={topPad}
              ribbonH={ribbonH}
              dropLineH={RIBBON_GAP + HISTORY_H + historyGap + lanesH + YEAR_LABEL_H}
              fontSize={fontSize}
            />
          )}

          {/* ─── 档案录入直方图 ──────────────────────────────────────── */}
          {historyMonths.entries.length > 0 && (
            <>
              <text
                x={axisX}
                y={historyTop + 10}
                className="fill-muted-foreground"
                fontSize={fontSize}
                fontFamily={MONO}
              >
                {t('strata.axisHistory')}
              </text>
              {historyMonths.entries.map(([month, count], i) => {
                const step =
                  (canvasW - axisX - rightPad) / historyMonths.entries.length;
                const h = Math.max(2, (count / historyMonths.max) * (HISTORY_H - 12));
                return (
                  <rect
                    key={month}
                    x={axisX + i * step}
                    y={historyTop + HISTORY_H - h}
                    width={Math.max(1, step - 2)}
                    height={h}
                    className="fill-foreground opacity-50 dark:opacity-70"
                  >
                    <title>{`${month}: ${count}`}</title>
                  </rect>
                );
              })}
            </>
          )}

          {/* ─── 年份列背景（hover 高亮）──────────────────────────────── */}
          {yearRange.map((year, colIdx) => (
            <rect
              key={year}
              x={axisX + colIdx * colW}
              y={laneAreaTop}
              width={colW}
              height={lanesH + YEAR_LABEL_H}
              className={hoveredYear === year ? 'fill-foreground/5' : 'fill-transparent'}
              onMouseEnter={() => {
                if (!isTouch()) setHoveredYear(year);
              }}
              onMouseLeave={() => setHoveredYear(null)}
            />
          ))}

          {/* ─── 类型带 ──────────────────────────────────────────────── */}
          {swimlanes.map((sl, laneIdx) => {
            const lane = layout.lanes[laneIdx];
            const laneTop = laneAreaTop + lane.top;
            const laneH = lane.bandTop - lane.top + lane.bandH;
            const isPinned = pinnedLane === sl.type;
            const togglePin = () => toggle({ kind: 'lane', type: sl.type });
            // 名字整行（窄屏）/ 整格（宽屏）都能点，不只是字的笔画
            const hit =
              nameRowH > 0
                ? { x: 0, w: canvasW, h: nameRowH }
                : { x: 0, w: axisX, h: laneH };
            const nameY =
              nameRowH > 0
                ? laneTop + nameRowH - 5
                : laneTop + laneH / 2 + fontSize * 0.36;
            return (
              <g key={sl.type}>
                {laneIdx > 0 && (
                  <line
                    x1={axisX}
                    y1={laneTop - 2}
                    x2={canvasW - rightPad}
                    y2={laneTop - 2}
                    className="stroke-border"
                    strokeWidth={0.5}
                    opacity={0.5}
                  />
                )}
                <g
                  role="button"
                  tabIndex={0}
                  aria-pressed={isPinned}
                  aria-label={t('strata.lane.pin.aria', { type: sl.displayLabel })}
                  data-testid={`lane-label-${sl.type}`}
                  data-strata-selection={isPinned || undefined}
                  className="focus:outline-none focus-visible:outline-2 focus-visible:outline-foreground cursor-pointer"
                  onClick={() => {
                    if (!isTouchTap()) togglePin();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      togglePin();
                    }
                  }}
                  onMouseEnter={() => {
                    if (!isTouch()) setHoveredLane(sl.type);
                  }}
                  onMouseLeave={() => setHoveredLane(null)}
                >
                  <title>{sl.displayLabel}</title>
                  <rect
                    x={hit.x}
                    y={laneTop}
                    width={hit.w}
                    height={hit.h}
                    fill="transparent"
                    pointerEvents="all"
                  />
                  {/* 钉住标记：左缘短竖条，不依赖文字宽度 */}
                  {isPinned && (
                    <rect
                      data-testid={`lane-pin-marker-${sl.type}`}
                      x={nameRowH > 0 ? 2 : 4}
                      y={nameY - fontSize * 0.85}
                      width={nameRowH > 0 ? 2.5 : 1.5}
                      height={fontSize}
                      className="fill-foreground"
                    />
                  )}
                  <text
                    x={nameRowH > 0 ? axisX : axisX - 8}
                    y={nameY}
                    textAnchor={nameRowH > 0 ? 'start' : 'end'}
                    className="fill-foreground"
                    fontSize={fontSize}
                    fontFamily={MONO}
                    opacity={effectiveLane === sl.type ? 1 : 0.75}
                  >
                    {laneName(laneIdx)}
                  </text>
                </g>
                {cells
                  .filter((c) => c.laneIdx === laneIdx && c.year !== null)
                  .map(renderCell)}
              </g>
            );
          })}

          {/* ─── 缺年份的列：在年表之外，播头不影响它 ─────────────────── */}
          {hasUnknownYear && (
            <g data-testid="strata-unknown-year-col">
              <text
                x={unknownColX + colW / 2}
                y={laneAreaTop + lanesH + YEAR_LABEL_H - 4}
                textAnchor="middle"
                className="fill-muted-foreground"
                fontSize={fontSize}
                fontFamily={MONO}
                opacity={0.6}
              >
                ?
              </text>
              {cells.filter((c) => c.year === null).map(renderCell)}
            </g>
          )}

          {/* ─── 底部年份 ────────────────────────────────────────────── */}
          {yearRange.map((year, colIdx) => {
            const isActive = hoveredYear === year || selectedCell?.year === year;
            if (!isActive && !yearLabels.has(year)) return null;
            return (
              <text
                key={year}
                x={axisX + colIdx * colW + colW / 2}
                y={laneAreaTop + lanesH + YEAR_LABEL_H - 4}
                textAnchor="middle"
                className={isActive ? 'fill-foreground' : 'fill-muted-foreground'}
                fontSize={fontSize}
                fontFamily={MONO}
              >
                {String(year).slice(2)}
              </text>
            );
          })}
        </svg>
      </div>
    </div>
  );

  const legend = (
    <Legend
      separatorBefore="unknownYear"
      items={[
        { key: 'held', glyph: <HeldGlyph />, label: t('strata.legend.held') },
        { key: 'external', glyph: <ExternalGlyph />, label: t('strata.legend.external') },
        { key: 'departed', glyph: <DepartedGlyph />, label: t('strata.legend.departed') },
        { key: 'degenerate', glyph: <DegenerateGlyph />, label: t('strata.legend.degenerate') },
        { key: 'unknownYear', glyph: <UnknownYearGlyph />, label: t('strata.legend.unknownYear') },
      ]}
    />
  );
  const gapNote = historyDensity && (
    <p className="text-xs text-muted-foreground max-w-2xl italic">
      {t('strata.gapNote', historyDensity)}
    </p>
  );

  // ─── 信息条内容。优先级：hover 的方块 > hover 的年份 > 选中的格 / 带 > 总览 ───
  // hover 高于选中：鼠标临时看别的，移开就回到选中的内容
  const cellInfo = cells.find(
    (c) => c.type === selectedCell?.type && c.year === selectedCell.year
  );
  const laneInfo = pinnedLane !== null ? laneStatsMap.get(pinnedLane) : undefined;
  const info = hoveredArtwork ? (
    <>
      <div className="font-bold">{titleOf(hoveredArtwork) || hoveredArtwork.id}</div>
      <div className="text-muted-foreground">
        {hoveredArtwork.year ?? '—'} · {hoveredArtwork.type ?? '(untyped)'}
      </div>
    </>
  ) : hoveredYear !== null ? (
    <>
      <div className="font-bold">
        {t('strata.tooltip.yearLabel', { year: hoveredYear })}
      </div>
      <div className="text-muted-foreground">
        {t('strata.tooltip.count', {
          count: artworks.filter((a) => parseYearAnchor(a.year) === hoveredYear).length,
        })}
      </div>
    </>
  ) : cellInfo ? (
    <div data-testid="strata-cell-panel">
      <div className="font-bold">
        {swimlanes[cellInfo.laneIdx].displayLabel} ·{' '}
        {cellInfo.year ?? t('strata.legend.unknownYear')}
      </div>
      <div className="text-muted-foreground pb-1">
        {t('strata.tooltip.count', { count: cellInfo.artworks.length })}
      </div>
      {cellInfo.artworks.map((a, i) => {
        const own = ownershipMap.get(a.id) ?? HELD;
        return (
          <DockRow
            key={a.id ?? i}
            title={titleOf(a) || t('strata.aria.untitled')}
            detail={[
              t(`strata.legend.${own.bucket}`),
              own.isDegenerate && t('strata.legend.degenerate'),
            ]
              .filter(Boolean)
              .join(' · ')}
            onClick={() => openArtwork(a)}
          />
        );
      })}
    </div>
  ) : laneInfo ? (
    <LanePanel lane={laneInfo} />
  ) : (
    <div className="text-muted-foreground">
      {t('strata.summary.overview', {
        artworks: artworks.length,
        types: swimlanes.length,
        yearSpan:
          yearRange.length > 1
            ? `${yearRange[0]}–${yearRange[yearRange.length - 1]}`
            : (yearRange[0] ?? '—'),
      })}
    </div>
  );

  return (
    <div ref={rootRef} className="space-y-3 lg:space-y-4">
      <ViewHeader
        title={t('strata.heading')}
        description={t('strata.description')}
        aside={isCompact && playButton}
      />
      {chart}
      {isCompact ? (
        <>
          <p className="text-xs text-muted-foreground">{t('strata.selection.hint')}</p>
          {legend}
          {gapNote}
          <ViewDescription>{t('strata.description')}</ViewDescription>
        </>
      ) : (
        <>
          {gapNote}
          {legend}
        </>
      )}
      <InfoDock
        selected={cellInfo || laneInfo ? selectionKey(selection) : null}
        onClose={() => setSelection(null)}
        closeLabel={t('strata.selection.close')}
        side={dockSide}
      >
        {info}
      </InfoDock>
    </div>
  );
}

/** 钉住一条带时的概况 */
function LanePanel({ lane }: { lane: LaneStats }) {
  const { t } = useTranslation('visualize');
  // 符号用 Unicode 字符而不是 inline SVG：信息条是 HTML，SVG 会破坏等宽字体的对齐
  const ownership = [
    ['held', '◻'],
    ['external', '▦'],
    ['departed', '◼'],
    ['degenerate', '✕'],
  ] as const;
  return (
    <div data-testid="lane-pin-panel">
      <div className="font-bold">{lane.displayLabel}</div>
      <div className="text-muted-foreground">
        {t('strata.lane.summary.artworks', { count: lane.artworkCount })}
        {' · '}
        {t('strata.lane.summary.editions', { count: lane.editionCount })}
      </div>
      <div className="text-muted-foreground flex flex-wrap gap-x-3">
        {ownership.map(([key, glyph]) => (
          <span key={key} data-testid={`lane-pin-${key}`}>
            {glyph} {t(`strata.lane.summary.${key}`, { count: lane.ownership[key] })}
          </span>
        ))}
      </div>
      <div className="text-muted-foreground">
        {lane.yearSpan
          ? t('strata.lane.summary.yearSpan', {
              from: lane.yearSpan.min,
              to: lane.yearSpan.max,
            })
          : t('strata.lane.summary.yearSpanEmpty')}
      </div>
    </div>
  );
}
