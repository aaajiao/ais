import { useEffect, useRef } from 'react';
import { DOUBLE_TAP_SETTLE_MS } from './useTouchTap';

/**
 * 手机上信息卡片贴着屏幕底部，刚选中的东西可能正好被它盖住：把页面往上滚一点。
 * 返回的 ref 挂在视图根节点上（卡片在它里面）。桌面端卡片不悬浮，什么都不做。
 *
 * 只在换了选中对象时滚一次；之后拖动、布局变化都不动页面。返回时恢复出来的选中也不滚，
 * 那时的位置就是离开时的位置。
 *
 * 等双击的时间过了才滚：马上滚的话，图会从手指下面滑走，第二下就点到图外面去了。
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
  const lastKey = useRef(selectedKey);
  useEffect(() => {
    if (selectedKey === lastKey.current) return;
    lastKey.current = selectedKey;
    if (!selectedKey) return;
    const timer = setTimeout(() => {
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
    }, DOUBLE_TAP_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [selectedKey]);
  return rootRef;
}
