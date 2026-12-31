import type { VizEdition } from '@/hooks/queries/useVisualizationData';

export interface MarketsDotProps {
  edition: VizEdition;
  x: number;
  y: number;
  r: number;
  /** 没记录价格：空心圆，不表达大小 */
  isHollow: boolean;
  opacity: number;
  ariaLabel: string;
  /** 手机上点中的那一笔 */
  isPicked: boolean;
  /** 鼠标 / 键盘焦点在这一笔上 */
  isHovered: boolean;
  /** 跨视图选中的作品，它的每一笔都加虚线圈 */
  isArtworkSelected: boolean;
  onHover: (edition: VizEdition | null) => void;
  onOpen: (edition: VizEdition) => void;
  isTouchTap: () => boolean;
}

/** 一笔成交。鼠标 / 键盘直接打开；手指点由画布统一处理，见 useTouchTap */
export function MarketsDot({
  edition,
  x,
  y,
  r,
  isHollow,
  opacity,
  ariaLabel,
  isPicked,
  isHovered,
  isArtworkSelected,
  onHover,
  onOpen,
  isTouchTap,
}: MarketsDotProps) {
  const hover = (next: VizEdition | null) => {
    if (!isTouchTap()) onHover(next);
  };
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-pressed={isHovered || isPicked}
      data-testid={isHollow ? 'markets-noprice-dot' : 'markets-dot'}
      data-selected={isArtworkSelected || undefined}
      data-markets-picked={isPicked || undefined}
      className="cursor-pointer outline-none focus-visible:[&>circle]:opacity-100"
      onMouseEnter={() => hover(edition)}
      onMouseLeave={() => hover(null)}
      onFocus={() => hover(edition)}
      onBlur={() => onHover(null)}
      onClick={() => {
        if (!isTouchTap()) onOpen(edition);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(edition);
        }
      }}
    >
      {isHollow ? (
        <circle
          cx={x}
          cy={y}
          r={r}
          fill="none"
          pointerEvents="all"
          className="stroke-foreground hover:stroke-[2px]"
          strokeWidth={1.5}
          opacity={opacity}
        />
      ) : (
        <circle
          cx={x}
          cy={y}
          r={r}
          className="fill-foreground transition-opacity hover:opacity-100"
          opacity={opacity}
        />
      )}
      {isArtworkSelected && (
        <circle
          data-testid={`markets-selection-ring-${edition.id}`}
          cx={x}
          cy={y}
          r={r + 3}
          fill="none"
          className="stroke-foreground pointer-events-none"
          strokeWidth={1.2}
          strokeDasharray="2 2"
        />
      )}
      {isPicked && (
        <circle
          cx={x}
          cy={y}
          r={r + 4}
          fill="none"
          className="stroke-foreground pointer-events-none"
          strokeWidth={1.5}
        />
      )}
    </g>
  );
}
