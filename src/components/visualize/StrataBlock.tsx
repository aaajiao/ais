import { cn } from '@/lib/utils';
import type { VizArtwork } from '@/hooks/queries/useVisualizationData';
import type { ArtworkOwnershipState } from './strataUtils';

export const STRATA_DOT_PATTERN_ID = 'viz-strata-pattern-dots';
// X 标记画在 solid fill-foreground 方块之上，必须用 stroke-background 形成反差
// （同色 stroke-foreground 会跟 fill 合并不可见）
const X_MARK_STROKE = 1.2;
const X_MARK_OPACITY = 0.9;

export interface StrataBlockProps {
  artwork: VizArtwork;
  x: number;
  y: number;
  size: number;
  ownership: ArtworkOwnershipState;
  /** lane 聚焦 / 播头之后淡化 的 opacity className */
  stateCls: string;
  /** 缺年份：强制空心，优先级高于 ownership */
  isUnknownYear?: boolean;
  isSelected: boolean;
  ariaLabel: string;
  onHover: (artwork: VizArtwork | null) => void;
  onActivate: (artwork: VizArtwork) => void;
  /** 手指点：不处理，冒泡给画布 */
  isTouchTap: () => boolean;
}

/** 一件作品 = 一个方块。鼠标点一下直接打开 */
export function StrataBlock({
  artwork,
  x,
  y,
  size,
  ownership,
  stateCls,
  isUnknownYear = false,
  isSelected,
  ariaLabel,
  onHover,
  onActivate,
  isTouchTap,
}: StrataBlockProps) {
  const disabled = !artwork.id;
  return (
    <g
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      data-block="true"
      data-ownership={ownership.bucket}
      data-degenerate={ownership.isDegenerate || undefined}
      data-unknown-year={isUnknownYear || undefined}
      data-selected={isSelected || undefined}
      className={cn(
        'focus:outline-none focus-visible:outline-2 focus-visible:outline-foreground',
        !disabled && 'cursor-pointer'
      )}
      onMouseEnter={() => {
        if (!isTouchTap()) onHover(artwork);
      }}
      onMouseLeave={() => {
        if (!isTouchTap()) onHover(null);
      }}
      onClick={(e) => {
        if (isTouchTap()) return;
        e.stopPropagation();
        onActivate(artwork);
      }}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onActivate(artwork);
        }
      }}
    >
      <OwnershipShape
        x={x}
        y={y}
        size={size}
        ownership={ownership}
        stateCls={stateCls}
        forceStrokeOnly={isUnknownYear}
      />
      {/* 跨视图选中：虚线框包住方块外缘 */}
      {isSelected && (
        <rect
          data-testid={`strata-selection-ring-${artwork.id}`}
          x={x - 1.5}
          y={y - 1.5}
          width={size + 3}
          height={size + 3}
          fill="none"
          className="stroke-foreground pointer-events-none"
          strokeWidth={1.2}
          strokeDasharray="2 2"
        />
      )}
    </g>
  );
}

// 按 ownership 决定方块形态：
//   held / 缺年份 → 空心；external → 点阵；departed → 实心；degenerate → 主形上叠 X
function OwnershipShape({
  x,
  y,
  size,
  ownership,
  stateCls,
  forceStrokeOnly,
}: {
  x: number;
  y: number;
  size: number;
  ownership: ArtworkOwnershipState;
  stateCls: string;
  forceStrokeOnly: boolean;
}) {
  const strokeOnly = forceStrokeOnly || ownership.bucket === 'held';
  return (
    <>
      {strokeOnly ? (
        <rect
          x={x + 0.75}
          y={y + 0.75}
          width={size - 1.5}
          height={size - 1.5}
          fill="none"
          // fill=none 默认只有边线响应点击，强制整块都响应
          pointerEvents="all"
          className={cn(
            'stroke-foreground transition-opacity duration-100',
            stateCls
          )}
          strokeWidth={1.5}
        />
      ) : (
        <rect
          x={x}
          y={y}
          width={size}
          height={size}
          fill={
            ownership.bucket === 'external'
              ? `url(#${STRATA_DOT_PATTERN_ID})`
              : undefined
          }
          className={cn(
            // text-foreground 提供点阵 circle 的 currentColor
            ownership.bucket === 'external' ? 'text-foreground' : 'fill-foreground',
            'transition-opacity duration-100',
            stateCls
          )}
        />
      )}
      {ownership.isDegenerate && (
        <g
          data-mark="degenerate"
          className={cn(
            'stroke-background pointer-events-none transition-opacity duration-100',
            stateCls
          )}
          strokeWidth={X_MARK_STROKE}
          strokeLinecap="round"
          opacity={X_MARK_OPACITY}
        >
          <line
            x1={x + size * 0.1}
            y1={y + size * 0.1}
            x2={x + size * 0.9}
            y2={y + size * 0.9}
          />
          <line
            x1={x + size * 0.9}
            y1={y + size * 0.1}
            x2={x + size * 0.1}
            y2={y + size * 0.9}
          />
        </g>
      )}
    </>
  );
}
