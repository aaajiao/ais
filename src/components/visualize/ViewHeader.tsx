import type { ReactNode } from 'react';
import { useIsCompact } from '@/hooks/useMediaQuery';

export interface ViewHeaderProps {
  title: string;
  description: string;
  /** 标题右侧的控件（播放、缩放、分组）。移动端放这里，不占图的地方 */
  aside?: ReactNode;
}

/**
 * 每个视图顶部的标题行。
 *
 * 移动端只留标题 + 控件一行，说明文字挪到图下面（`ViewDescription`）——
 * 手机首屏的高度要先给图。
 */
export function ViewHeader({ title, description, aside }: ViewHeaderProps) {
  const isCompact = useIsCompact();
  return (
    <header className="space-y-1 max-lg:clock-view">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm lg:text-base font-bold uppercase tracking-wider min-w-0">
          {title}
        </h2>
        {aside}
      </div>
      {!isCompact && (
        <p className="text-sm text-muted-foreground max-w-2xl leading-relaxed">
          {description}
        </p>
      )}
    </header>
  );
}

/** 移动端放在图下面的说明文字；桌面端已经在 ViewHeader 里，这里不重复 */
export function ViewDescription({ children }: { children: ReactNode }) {
  const isCompact = useIsCompact();
  if (!isCompact) return null;
  return (
    <p className="text-xs text-muted-foreground leading-relaxed">{children}</p>
  );
}
