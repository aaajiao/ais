import { useLayoutEffect, useState } from 'react';

export interface ElementSize {
  width: number;
  height: number;
}

/**
 * 量元素的 content box（CSS px），随 ResizeObserver 更新。
 *
 * 返回 callback ref + 尺寸。未测到时是 0×0（SSR / happy-dom / 首帧前），
 * 调用方自己给兜底尺寸。折叠屏开合会在很短时间里连发 2–3 次尺寸，这里不去抖：
 * 每次都是一次纯布局重算，去抖反而会让画面停在错误的中间尺寸。
 */
export function useElementSize<T extends Element>(): [
  (node: T | null) => void,
  ElementSize,
] {
  const [node, setNode] = useState<T | null>(null);
  const [size, setSize] = useState<ElementSize>({ width: 0, height: 0 });

  useLayoutEffect(() => {
    if (!node) return;
    const update = (width: number, height: number) => {
      setSize((prev) =>
        Math.abs(prev.width - width) < 0.5 && Math.abs(prev.height - height) < 0.5
          ? prev
          : { width, height }
      );
    };
    const cs = getComputedStyle(node);
    const px = (v: string) => Number.parseFloat(v) || 0;
    const rect = node.getBoundingClientRect();
    // 首次同步量一次，避免第一帧用兜底尺寸画完再跳
    update(
      Math.max(
        0,
        rect.width -
          px(cs.paddingLeft) - px(cs.paddingRight) -
          px(cs.borderLeftWidth) - px(cs.borderRightWidth)
      ),
      Math.max(
        0,
        rect.height -
          px(cs.paddingTop) - px(cs.paddingBottom) -
          px(cs.borderTopWidth) - px(cs.borderBottomWidth)
      )
    );
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const box = entries[entries.length - 1].contentRect;
      update(box.width, box.height);
    });
    ro.observe(node);
    return () => ro.disconnect();
  }, [node]);

  return [setNode, size];
}
