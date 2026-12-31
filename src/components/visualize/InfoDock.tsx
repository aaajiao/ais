import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { IconButton } from '@/components/ui/icon-button';
import { useIsCompact } from '@/hooks/useMediaQuery';
import { cn } from '@/lib/utils';
import { DOUBLE_TAP_SETTLE_MS } from './useTouchTap';

export interface InfoDockProps {
  /** 选中内容的 key；没选中为 null。移动端有选中时贴在底部导航上方，随时可见 */
  selected: string | null;
  onClose: () => void;
  closeLabel: string;
  /** 矮横屏时靠哪边：放在选中元素的对侧，不盖住它 */
  side?: 'left' | 'right';
  children: ReactNode;
}

/**
 * 视图底部的信息条。必须是视图根节点的最后一个子元素。
 *
 * - 桌面端：原来的信息条，待在文档流里。
 * - 移动端且有选中：`sticky bottom-0`，贴着底部导航。用 sticky 而不是 fixed，
 *   是因为它自己占位，滚到底时不会盖住最后几行；`<main>` 的 padding-bottom 已经
 *   让开了导航栏，所以 bottom 就是 0，不要再加 nav 高度。导航收起时 bottom 是负的，
 *   正好抵掉那段 padding。
 *
 * 信息条是第一下点出来的，常常正好弹在手指下面。刚换选中的一小段时间里它不接触摸：
 * 双击的第二下要穿过去落在图上，不能变成点开某一行。
 */
export function InfoDock({
  selected,
  onClose,
  closeLabel,
  side = 'right',
  children,
}: InfoDockProps) {
  const isCompact = useIsCompact();
  const docked = isCompact && selected !== null;
  const dockKey = docked ? selected : null;
  const [settledKey, setSettledKey] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setSettledKey(dockKey), DOUBLE_TAP_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [dockKey]);
  return (
    <div
      data-testid="visualize-info"
      data-docked={docked || undefined}
      className={cn(
        'border-t pt-3 text-xs font-mono',
        docked
          ? [
              'sticky bottom-0 z-20 -mx-4 px-4 pb-3 bg-background border-foreground',
              // 底部导航收起时跟着落到屏幕底，让开 home indicator
              'transition-[bottom] duration-200 motion-reduce:transition-none',
              'nav-hidden:-bottom-[var(--spacing-nav-bottom)] nav-hidden:pb-[max(0.75rem,var(--safe-area-bottom))]',
              'max-h-[45dvh] overflow-y-auto overscroll-contain',
              'short:mx-0 short:w-[22rem] short:max-w-[50%] short:border short:max-h-[min(60dvh,calc(var(--screen-height)-var(--spacing-nav-bottom)-var(--clock-bottom)-0.5rem))]',
              'short:nav-hidden:-bottom-[var(--spacing-nav-height)] short:nav-hidden:pb-3',
              side === 'left' ? 'short:mr-auto' : 'short:ml-auto',
              settledKey !== dockKey && 'pointer-events-none',
            ]
          : 'min-h-[3.5rem] border-border space-y-0.5'
      )}
    >
      {docked ? (
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0 space-y-0.5">{children}</div>
          <IconButton
            variant="ghost"
            label={closeLabel}
            onClick={onClose}
            className="-mt-2 -mr-2 shrink-0 md:size-11"
          >
            <X />
          </IconButton>
        </div>
      ) : (
        children
      )}
    </div>
  );
}

export interface DockRowProps {
  title: ReactNode;
  detail?: ReactNode;
  onClick: () => void;
  ariaLabel?: string;
  testId?: string;
}

/** 信息条里的一行可点条目：至少 44px 高，右侧箭头表示会打开页面 */
export function DockRow({ title, detail, onClick, ariaLabel, testId }: DockRowProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      data-testid={testId}
      className="group w-full min-h-11 flex items-center gap-3 py-1.5 text-left border-t border-border first:border-t-0 cursor-pointer active:bg-foreground/10"
    >
      <span className="flex-1 min-w-0">
        <span className="block truncate">{title}</span>
        {detail && (
          <span className="block truncate text-muted-foreground">{detail}</span>
        )}
      </span>
      <ArrowRight
        className="w-4 h-4 shrink-0 text-muted-foreground group-hover:text-foreground"
        aria-hidden="true"
      />
    </button>
  );
}
