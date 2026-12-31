import { useTranslation } from 'react-i18next';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { IconButton } from '@/components/ui/icon-button';

export interface MapZoomControlProps {
  zoom: number;
  canZoomIn: boolean;
  canZoomOut: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  /** 手机：横排 44px 按钮，放标题行，不占地图。电脑：叠在地图右上角 */
  isCompact: boolean;
}

export function MapZoomControl({
  zoom,
  canZoomIn,
  canZoomOut,
  onZoomIn,
  onZoomOut,
  onReset,
  isCompact,
}: MapZoomControlProps) {
  const { t } = useTranslation('visualize');
  const percent = `${Math.round(zoom * 100)}%`;

  if (isCompact) {
    return (
      <div className="flex items-center shrink-0 font-mono text-xs -my-1 -mr-2 [&_button]:size-11">
        {/* 放最左：出现 / 消失时，右边的加减号不会移位 */}
        {canZoomOut && (
          <IconButton
            variant="ghost"
            label={t('diaspora.zoom.resetAria')}
            onClick={onReset}
          >
            <RotateCcw />
          </IconButton>
        )}
        <IconButton
          variant="ghost"
          label={t('diaspora.zoom.outAria')}
          disabled={!canZoomOut}
          onClick={onZoomOut}
        >
          <Minus />
        </IconButton>
        <span className="w-10 text-center tabular-nums">{percent}</span>
        <IconButton
          variant="ghost"
          label={t('diaspora.zoom.inAria')}
          disabled={!canZoomIn}
          onClick={onZoomIn}
        >
          <Plus />
        </IconButton>
      </div>
    );
  }

  const button =
    'px-2 py-1.5 cursor-pointer hover:bg-muted disabled:opacity-30 disabled:cursor-not-allowed transition-colors flex justify-center';
  return (
    <div className="absolute top-2 right-2 z-10 flex flex-col bg-background/90 border border-border font-mono text-xs divide-y divide-border">
      <button
        type="button"
        onClick={onZoomIn}
        disabled={!canZoomIn}
        aria-label={t('diaspora.zoom.inAria')}
        className={button}
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
      <span className="w-12 py-1 text-center tabular-nums">{percent}</span>
      <button
        type="button"
        onClick={onZoomOut}
        disabled={!canZoomOut}
        aria-label={t('diaspora.zoom.outAria')}
        className={button}
      >
        <Minus className="w-3.5 h-3.5" />
      </button>
      {canZoomOut && (
        <button
          type="button"
          onClick={onReset}
          aria-label={t('diaspora.zoom.resetAria')}
          className={button}
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
