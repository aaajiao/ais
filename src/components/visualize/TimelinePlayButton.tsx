import { useTranslation } from 'react-i18next';
import { Pause, Play } from 'lucide-react';
import { IconButton } from '@/components/ui/icon-button';

export interface TimelinePlayButtonProps {
  playing: boolean;
  onToggle: () => void;
  /** 手机：44px，放标题行。电脑：叠在图右上角，跟时间轴同一行 */
  isCompact: boolean;
}

/**
 * 时间轴的播放按钮。是普通 HTML，不放进 SVG：WebKit 里 `foreignObject` 的按钮点不中，
 * 图缩小时按钮也会跟着缩到十几像素。
 */
export function TimelinePlayButton({
  playing,
  onToggle,
  isCompact,
}: TimelinePlayButtonProps) {
  const { t } = useTranslation('visualize');
  const label = playing ? t('timeline.pause') : t('timeline.play');
  const Icon = playing ? Pause : Play;
  if (isCompact) {
    return (
      <IconButton
        variant="ghost"
        label={label}
        aria-pressed={playing}
        onClick={onToggle}
        className="-my-1 -mr-2 shrink-0 md:size-11"
      >
        <Icon />
      </IconButton>
    );
  }
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      title={label}
      aria-pressed={playing}
      className="absolute top-3 right-1 z-10 flex h-8 w-8 items-center justify-center cursor-pointer text-muted-foreground hover:text-foreground transition-colors"
    >
      <Icon className="w-3.5 h-3.5" />
    </button>
  );
}
