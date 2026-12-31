import type { ReactNode } from 'react';

/**
 * 详情页底部的操作栏。手机和平板竖屏：固定在底部导航上面，往下滑一起收起。
 * 横放的手机（flat）太矮，固定着会盖住半张图，和电脑一样跟在页面最后。
 */
export function PageActions({ children }: { children: ReactNode }) {
  return (
    <div
      data-nav-bar
      className={[
        'flex gap-3 border-border',
        'max-lg:fixed max-lg:bottom-[var(--spacing-nav-bottom)] max-lg:inset-x-0 max-lg:z-30 max-lg:bg-background max-lg:border-t',
        'max-lg:py-4 short:py-2 max-lg:pl-[calc(1rem+var(--safe-area-left))] max-lg:pr-[calc(1rem+var(--safe-area-right))]',
        'max-lg:transition-transform max-lg:duration-200 motion-reduce:transition-none nav-hidden:translate-y-[calc(100%+var(--spacing-nav-bottom))]',
        'flat:static! flat:translate-none! flat:mt-6 flat:p-0! flat:border-0!',
        'lg:mt-6 lg:p-4 lg:bg-card lg:border lg:rounded-xl lg:justify-end',
      ].join(' ')}
    >
      {children}
    </div>
  );
}
