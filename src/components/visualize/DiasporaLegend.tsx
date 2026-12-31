import { useTranslation } from 'react-i18next';
import type { LocationType } from '@/lib/database.types';
import { generateOrganicPath, getNodeVisual } from './diasporaUtils';

const NODE_CHIPS: [
  labelKey: string,
  kind: 'location' | 'named_private',
  type: LocationType | null,
][] = [
  ['museum', 'location', 'museum'],
  ['gallery', 'location', 'gallery'],
  ['private_collection', 'location', 'private_collection'],
  ['other', 'location', 'other'],
  ['namedBuyer', 'named_private', null],
];

/**
 * 图例，跟图上的节点一一对应（单色，靠形状 + 填充区分）。
 * 工作室不在这里：工作室的版本聚合在中心节点，外圈不画。
 * 每个 chip 按 `visual.shape` 画，跟 DiasporaMap 同源。
 */
export function DiasporaLegend() {
  const { t } = useTranslation('visualize');
  const label = (key: string) => (
    <span className="text-muted-foreground">{t(`diaspora.legend.${key}`)}</span>
  );
  const divider = (
    <span aria-hidden="true" className="opacity-30 px-1 hidden lg:inline">
      │
    </span>
  );
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
      {NODE_CHIPS.map(([labelKey, kind, type]) => {
        const visual = getNodeVisual(kind, type, 1);
        // chip 固定 r=8：再小就看不出轮廓的不规则
        const outline = generateOrganicPath(10, 10, 8, type ?? 'namedBuyer-chip');
        return (
          <span
            key={labelKey}
            data-testid={`diaspora-legend-${labelKey}`}
            className="flex items-center gap-1.5"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 20 20"
              aria-hidden="true"
              className="text-foreground shrink-0"
            >
              {visual.shape === 'square' ? (
                <rect
                  data-shape={visual.shape}
                  x={3}
                  y={3}
                  width={14}
                  height={14}
                  fill="currentColor"
                  opacity={visual.opacity}
                />
              ) : visual.shape === 'blob-outline' ? (
                <path
                  data-shape={visual.shape}
                  d={outline}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.5}
                  opacity={visual.opacity}
                />
              ) : (
                <path
                  data-shape={visual.shape}
                  d={outline}
                  fill="currentColor"
                  opacity={visual.opacity}
                />
              )}
              {visual.shape === 'blob-with-ring' && (
                <circle
                  cx={10}
                  cy={10}
                  r={8 * 0.45}
                  fill="none"
                  className="stroke-background"
                  strokeWidth={1.2}
                  opacity={visual.opacity}
                />
              )}
            </svg>
            {label(labelKey)}
          </span>
        );
      })}
      {divider}
      <span
        data-testid="diaspora-legend-anonymous"
        className="flex items-center gap-1.5"
      >
        <span className="inline-block w-3 h-3 rounded-full bg-foreground opacity-55" />
        {label('anonymous')}
      </span>
      {divider}
      <span
        data-testid="diaspora-legend-untracked"
        className="flex items-center gap-1.5"
      >
        <span className="inline-block w-3 h-3 rounded-full border border-foreground opacity-60" />
        {label('untracked')}
      </span>
    </div>
  );
}
