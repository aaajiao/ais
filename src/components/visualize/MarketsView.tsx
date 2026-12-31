import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useElementSize } from '@/hooks/useElementSize';
import { useHistoryState } from '@/hooks/useHistoryState';
import { useIsCompact, useIsShort } from '@/hooks/useMediaQuery';
import type { VizArtwork, VizEdition } from '@/hooks/queries/useVisualizationData';
import {
  groupEditionsByCurrency,
  computeCurrencyStats,
  getSalesWithoutPrice,
  layoutMarkets,
  priceToRadius,
  priceToY,
  spreadDots,
} from './marketsUtils';
import { MarketsDot } from './MarketsDot';
import MarketsTimelineRibbon from './MarketsTimelineRibbon';
import { TimelinePlayButton } from './TimelinePlayButton';
import { useTimelineCutoff } from './useTimelineCutoff';
import { DockRow, InfoDock } from './InfoDock';
import { Legend } from './Legend';
import { PricedDotGlyph, NoPriceDotGlyph } from './legendGlyphs';
import { useRevealAboveDock } from './useRevealAboveDock';
import { nearestTargets, useTouchTap } from './useTouchTap';
import { ViewDescription, ViewHeader } from './ViewHeader';

export interface MarketsViewProps {
  artworks: VizArtwork[];
  editions: VizEdition[];
  /** 跨视图选中的 artwork id；该作品的所有散点放大 + 虚线圈 */
  selectedArtworkId?: string | null;
  /** 跨视图同步的回调。Markets 目前只接收选中、不发起，保留以统一四个 view 的签名 */
  onArtworkSelect?: (artworkId: string | null) => void;
}

const MONO = 'ui-monospace, monospace';

// hover opacity 与 Strata 对齐（locked design decision）：默认 0.65，hover 升 1.0
const DOT_OPACITY_DEFAULT = 0.65;
const DOT_OPACITY_HOVER = 1.0;
// 播头之后的"未来"散点：保留鬼影，0.15 让形状仍可见但不抢视觉重心
const DOT_OPACITY_FUTURE = 0.15;
const DOT_OPACITY_NO_PRICE = 0.75;
/** 再点一次同一位置时，只在真正叠在手指下的圆之间轮换 */
const OVERLAP_SLOP = 8;

interface Dot {
  id: string;
  edition: VizEdition;
  /** null = 没记录价格 */
  currency: string | null;
  x: number;
  y: number;
  r: number;
}

function formatPrice(price: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(price);
  } catch {
    return `${currency} ${price.toLocaleString()}`;
  }
}

export default function MarketsView({
  artworks,
  editions,
  selectedArtworkId = null,
}: MarketsViewProps) {
  const { t } = useTranslation('visualize');
  const navigate = useNavigate();
  const isCompact = useIsCompact();
  const isShort = useIsShort();
  const [measureRef, measured] = useElementSize<HTMLDivElement>();
  const { pointerProps, isTouch, isTouchTap, tapPoint } = useTouchTap(isCompact);

  const [hoveredEdition, setHoveredEdition] = useState<VizEdition | null>(null);
  /** 手机上点中的那一笔（edition id） */
  const [pickedId, setPickedId] = useHistoryState<string | null>(
    'markets.selection',
    null
  );
  const [dockSide, setDockSide] = useState<'left' | 'right'>('right');

  // ─── 数据变换 ──────────────────────────────────────────────────────────────
  const artworkMap = useMemo(
    () => new Map(artworks.map((a) => [a.id, a])),
    [artworks]
  );
  const groups = useMemo(
    () =>
      groupEditionsByCurrency(editions).map((g) => ({
        ...g,
        stats: computeCurrencyStats(g.sales),
      })),
    [editions]
  );
  // sold 但没记录价格 —— 主图下方单独一条，空心圆，不分货币
  const noPriceSales = useMemo(() => getSalesWithoutPrice(editions), [editions]);
  const hasNoPriceLane = noPriceSales.length > 0;
  const saleCount = groups.reduce((sum, g) => sum + g.sales.length, 0);

  // 所有货币共用一段日期，各列的纵向时间才可比
  const dateRange = useMemo(() => {
    const times = groups
      .flatMap((g) => g.sales)
      .map((ed) => ed.sale_date ?? ed.created_at)
      .filter((raw) => raw !== null)
      .map((raw) => new Date(raw).getTime());
    if (times.length === 0) return { min: new Date(0), max: new Date(0) };
    return { min: new Date(Math.min(...times)), max: new Date(Math.max(...times)) };
  }, [groups]);

  // ─── 时间播头 ──────────────────────────────────────────────────────────────
  /** 每一笔成交的日期，直方图按它数笔数 */
  const allSaleDates = useMemo(
    () =>
      groups
        .flatMap((g) => g.sales.map((ed) => ed.sale_date))
        .filter((d) => d !== null)
        .sort(),
    [groups]
  );
  /** 播头能停的地方：只有真实成交过的日子，不引入"假"刻度 */
  const stopDates = useMemo(() => Array.from(new Set(allSaleDates)), [allSaleDates]);
  const timeline = useTimelineCutoff(stopDates);
  const { cutoff } = timeline;
  const isAtLatest = cutoff === null || cutoff === stopDates[stopDates.length - 1];
  const showRibbon = stopDates.length > 1;

  // ─── 排版 ──────────────────────────────────────────────────────────────────
  const layout = useMemo(
    () =>
      layoutMarkets({
        width: measured.width || (isCompact ? 360 : 1200),
        isCompact,
        isShort,
        currencyCount: groups.length,
        hasRibbon: showRibbon,
        hasNoPrice: hasNoPriceLane,
      }),
    [measured.width, isCompact, isShort, groups.length, showRibbon, hasNoPriceLane]
  );
  const { canvasW, canvasH, padX, colW, fontSize, panelTop, panelH } = layout;

  const dots = useMemo<Dot[]>(() => {
    const priced = groups.flatMap(({ currency, sales, stats }, colIdx) => {
      const colLeft = padX + colIdx * colW;
      return spreadDots(
        sales.map((edition) => {
          // 每列独立 scale（原因见 marketsUtils.ts）
          const r = priceToRadius(
            Number(edition.sale_price),
            stats.min,
            stats.max,
            layout.maxR
          );
          const y = priceToY(edition.sale_date, edition, dateRange, panelH);
          return {
            id: edition.id,
            edition,
            currency,
            r,
            // 圆不出界
            y: panelTop + Math.max(r, Math.min(panelH - r, y)),
          };
        }),
        colLeft + layout.colPadX,
        colLeft + colW - layout.colPadX
      );
    });
    const noPrice = spreadDots(
      noPriceSales.map((edition) => ({
        id: edition.id,
        edition,
        currency: null,
        r: layout.noPriceDotR,
        y: layout.noPriceDotY,
      })),
      layout.noPriceLeft,
      canvasW - padX
    );
    return [...priced, ...noPrice];
  }, [groups, noPriceSales, dateRange, layout, canvasW, padX, colW, panelTop, panelH]);

  const picked = dots.find((d) => d.id === pickedId);
  const rootRef = useRevealAboveDock(picked?.id ?? null, (root) =>
    root.querySelector('[data-markets-picked]')
  );

  // ─── 空状态 ────────────────────────────────────────────────────────────────
  if (groups.length === 0 && !hasNoPriceLane) {
    return (
      <div className="py-24 text-center text-muted-foreground text-sm">
        {t('markets.empty')}
      </div>
    );
  }

  /** 作品在回收站里时没有名字，只显示编号 */
  const nameOf = (ed: VizEdition) => {
    const artwork = artworkMap.get(ed.artwork_id);
    return artwork?.title_en || artwork?.title_cn || null;
  };
  const headingOf = (ed: VizEdition) =>
    [ed.inventory_number ?? '—', nameOf(ed)].filter(Boolean).join(' · ');
  const openEdition = (ed: VizEdition) => {
    if (ed.id) navigate(`/editions/${ed.id}`);
  };

  /** 手指点：圆最小只有几像素，找最近的一个选中；同一处再点一次换下一个 */
  const handleSurfaceClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!isTouchTap()) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const scale = rect.width > 0 ? canvasW / rect.width : 1;
    const tap = tapPoint(e.currentTarget);
    const x = tap.x * scale;
    const y = tap.y * scale;
    if (y < layout.headerTop) return; // 时间轴
    setHoveredEdition(null); // 混用鼠标时，之前指着的那一笔会盖住刚点中的
    const near = nearestTargets(dots, x, y);
    const stacked = nearestTargets(dots, x, y, OVERLAP_SLOP);
    const i = stacked.findIndex((d) => d.id === pickedId);
    const next = i >= 0 ? stacked[i + 1] : near[0];
    setPickedId(next?.id ?? null);
    setDockSide(x < canvasW / 2 ? 'right' : 'left');
  };

  const renderDot = (dot: Dot, i: number) => {
    const { edition, currency } = dot;
    const isHovered = hoveredEdition !== null && hoveredEdition.id === edition.id;
    const isPicked = picked === dot;
    // 没有成交日的放不进时间轴：只有停在最新时才算"已经发生"
    const isFuture =
      !isAtLatest && (!edition.sale_date || edition.sale_date > cutoff);
    const isArtworkSelected =
      selectedArtworkId !== null && edition.artwork_id === selectedArtworkId;
    return (
      <MarketsDot
        key={edition.id || `dot-${i}`}
        edition={edition}
        x={dot.x}
        y={dot.y}
        r={currency !== null && isArtworkSelected ? dot.r * 1.5 : dot.r}
        isHollow={currency === null}
        opacity={
          currency === null
            ? DOT_OPACITY_NO_PRICE
            : isFuture
              ? DOT_OPACITY_FUTURE
              : isHovered || isPicked
                ? DOT_OPACITY_HOVER
                : DOT_OPACITY_DEFAULT
        }
        ariaLabel={
          currency === null
            ? headingOf(edition)
            : t('markets.dotLabel', {
                inv: edition.inventory_number ?? '—',
                title: nameOf(edition) ?? '—',
                price: formatPrice(Number(edition.sale_price), currency),
              })
        }
        isPicked={isPicked}
        isHovered={isHovered}
        isArtworkSelected={isArtworkSelected}
        onHover={(hovered) => {
          if (!hovered || !isTouch()) setHoveredEdition(hovered);
        }}
        onOpen={openEdition}
        isTouchTap={isTouchTap}
      />
    );
  };

  const playButton = showRibbon && (
    <TimelinePlayButton
      playing={timeline.playing}
      onToggle={timeline.togglePlay}
      isCompact={isCompact}
    />
  );

  const chart = (
    <div className="relative border border-border">
      {/* 播放按钮和时间轴都排在前面：键盘用户不用先走完所有圆点 */}
      {!isCompact && playButton}
      <div ref={measureRef}>
        <svg
          viewBox={`0 0 ${canvasW} ${canvasH}`}
          preserveAspectRatio="xMidYMid meet"
          className="block w-full select-none [-webkit-tap-highlight-color:transparent]"
          // 横向拖给时间轴，竖向留给页面。必须写在 svg 根上，写在内部图形上 WebKit 不认
          style={{ touchAction: 'pan-y pinch-zoom' }}
          role="img"
          aria-label={t('markets.heading')}
          {...pointerProps}
          onClick={handleSurfaceClick}
        >
          {/* ─── 时间播头 ────────────────────────────────────────────── */}
          {showRibbon && cutoff !== null && (
            <MarketsTimelineRibbon
              dates={stopDates}
              saleDates={allSaleDates}
              currentDate={cutoff}
              onDateChange={timeline.preview}
              onDateCommit={timeline.commit}
              onDateCancel={timeline.cancel}
              onPlayStep={timeline.advance}
              playing={timeline.playing}
              onPlayComplete={timeline.completePlay}
              xOffset={padX}
              axisWidth={layout.axisW}
              yTop={layout.ribbonTop}
              ribbonH={layout.ribbonH}
              fontSize={fontSize}
            />
          )}

          {/* ─── 货币列 ──────────────────────────────────────────────── */}
          {groups.map(({ currency, stats }, colIdx) => {
            const colLeft = padX + colIdx * colW;
            const colCenter = colLeft + colW / 2;
            return (
              <g key={currency}>
                {colIdx > 0 && (
                  <line
                    x1={colLeft}
                    y1={layout.headerTop}
                    x2={colLeft}
                    y2={layout.panelEnd - 4}
                    className="stroke-border"
                    strokeWidth={1}
                  />
                )}
                {/* <title> 让 screen reader 念出货币名 */}
                <text
                  x={colCenter}
                  y={panelTop - 8}
                  textAnchor="middle"
                  className="fill-foreground"
                  fontSize="12"
                  fontWeight="bold"
                  fontFamily={MONO}
                  letterSpacing="0.1em"
                  aria-label={t('markets.currencyLabel', { currency })}
                >
                  <title>{t('markets.currencyLabel', { currency })}</title>
                  {currency}
                </text>
                {!isCompact &&
                  [
                    `${t('markets.stat.count')} ${stats.count}`,
                    `${t('markets.stat.median')} ${formatPrice(stats.median, currency)}`,
                    `${t('markets.stat.sum')} ${formatPrice(stats.sum, currency)}`,
                  ].map((line, i) => (
                    <text
                      key={i}
                      x={colCenter}
                      y={panelTop + panelH + 16 + i * 12}
                      textAnchor="middle"
                      className="fill-muted-foreground"
                      fontSize={fontSize}
                      fontFamily={MONO}
                    >
                      {line}
                    </text>
                  ))}
              </g>
            );
          })}

          {/* 大圆先画、小圆后画，小的不会被盖住 */}
          {dots.filter((d) => d.currency !== null).map(renderDot)}

          {/* ─── 没记录价格的一条：不分货币，播头不影响它 ─────────────── */}
          {hasNoPriceLane && (
            <g data-testid="markets-noprice-lane">
              <line
                x1={padX}
                y1={layout.noPriceTop}
                x2={canvasW - padX}
                y2={layout.noPriceTop}
                className="stroke-border"
                strokeWidth={1}
              />
              <text
                x={padX + (isCompact ? 0 : 4)}
                y={layout.noPriceLabelY}
                className="fill-muted-foreground"
                fontSize={fontSize}
                fontFamily={MONO}
                opacity={0.85}
              >
                {t('markets.noPriceLane')} ({noPriceSales.length})
              </text>
              {dots.filter((d) => d.currency === null).map(renderDot)}
            </g>
          )}
        </svg>
      </div>
    </div>
  );

  const legend = (
    <Legend
      items={[
        { key: 'priced', glyph: <PricedDotGlyph />, label: t('markets.legend.priced') },
        { key: 'noPrice', glyph: <NoPriceDotGlyph />, label: t('markets.legend.noPrice') },
      ]}
    />
  );

  // hover 高于选中：鼠标临时看别的，移开就回到选中的那一笔
  const shown = hoveredEdition ?? picked?.edition;

  return (
    <div ref={rootRef} className="space-y-3 lg:space-y-4">
      <ViewHeader
        title={t('markets.heading')}
        description={t('markets.description')}
        aside={
          isCompact ? (
            playButton
          ) : (
            <span className="text-xs text-muted-foreground shrink-0">
              {t('markets.currenciesAvailable', { count: groups.length })}
            </span>
          )
        }
      />
      {chart}
      {isCompact && (
        <>
          {groups.length > 0 && <CurrencyTable groups={groups} />}
          <p className="text-xs text-muted-foreground">{t('markets.selection.hint')}</p>
        </>
      )}
      {legend}
      <ViewDescription>{t('markets.description')}</ViewDescription>
      <InfoDock
        selected={picked?.id ?? null}
        onClose={() => setPickedId(null)}
        closeLabel={t('markets.selection.close')}
        side={dockSide}
      >
        {shown ? (
          <>
            <div className="font-bold">
              {headingOf(shown)}
            </div>
            <div className="text-muted-foreground">
              {Number(shown.sale_price) > 0
                ? formatPrice(Number(shown.sale_price), shown.sale_currency ?? '')
                : t('markets.noPriceLane')}
              {' · '}
              {shown.buyer_name ?? t('markets.tooltip.noBuyer')}
            </div>
            <div className="text-muted-foreground">
              {shown.sale_date
                ? new Date(shown.sale_date).toLocaleDateString()
                : t('markets.tooltip.noDate')}
            </div>
            {shown === picked?.edition && (
              <DockRow
                title={t('markets.selection.open')}
                onClick={() => openEdition(shown)}
                testId="markets-open-edition"
              />
            )}
          </>
        ) : (
          <div className="text-muted-foreground">
            {t('markets.summary.overview', {
              sales: saleCount,
              currencies: groups.length,
            })}
          </div>
        )}
      </InfoDock>
    </div>
  );
}

/** 手机上每种货币的件数 / 中位 / 总额：普通表格，字号不随图缩放 */
function CurrencyTable({
  groups,
}: {
  groups: { currency: string; stats: { count: number; median: number; sum: number } }[];
}) {
  const { t } = useTranslation('visualize');
  return (
    <table
      data-testid="markets-stats"
      className="w-full text-xs font-mono tabular-nums [&_:is(th,td)]:py-1.5 [&_:is(th,td)]:text-right [&_:is(th,td):first-child]:text-left"
    >
      <thead className="text-muted-foreground [&_th]:font-normal">
        <tr>
          <th scope="col">{t('markets.stat.currency')}</th>
          <th scope="col">{t('markets.stat.count')}</th>
          <th scope="col">{t('markets.stat.median')}</th>
          <th scope="col">{t('markets.stat.sum')}</th>
        </tr>
      </thead>
      <tbody>
        {groups.map(({ currency, stats }) => (
          <tr key={currency} className="border-t border-border">
            <th scope="row" className="font-bold">
              {currency}
            </th>
            <td>{stats.count}</td>
            <td>{formatPrice(stats.median, currency)}</td>
            <td>{formatPrice(stats.sum, currency)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
