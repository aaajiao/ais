import { useEffect, useRef } from 'react';

/**
 * 手机上信息卡片贴着屏幕底部，刚选中的东西可能正好被它盖住：把页面往上滚一点。
 * 返回的 ref 挂在视图根节点上（卡片在它里面）。桌面端卡片不悬浮，什么都不做。
 *
 * 只在换了选中对象时滚一次；之后拖动、布局变化都不动页面。
 */
export function useRevealAboveDock(
  selectedKey: string | null,
  findTarget: (root: HTMLElement) => Element | null | undefined
) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const find = useRef(findTarget);
  useEffect(() => {
    find.current = findTarget;
  });
  useEffect(() => {
    if (!selectedKey) return;
    const root = rootRef.current;
    if (!root) return;
    const dock = root.querySelector('[data-docked]')?.getBoundingClientRect();
    const target = find.current(root)?.getBoundingClientRect();
    if (!dock || !target) return;
    // 矮横屏时卡片在一侧，不挡就不滚
    if (target.right < dock.left || target.left > dock.right) return;
    const hidden = target.bottom + 12 - dock.top;
    if (hidden > 0) {
      root.closest('main')?.scrollBy({ top: hidden, behavior: 'smooth' });
    }
  }, [selectedKey]);
  return rootRef;
}
