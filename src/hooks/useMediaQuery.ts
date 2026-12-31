import { useCallback, useSyncExternalStore } from 'react';

/**
 * 订阅一条 CSS media query。
 *
 * 只在 CSS 办不到的地方用（要换 DOM 顺序、换交互模型、换 SVG 几何）。
 * 纯样式差异仍然写 Tailwind 的 `lg:` / `short:`。
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia?.(query);
      mql?.addEventListener('change', onChange);
      return () => mql?.removeEventListener('change', onChange);
    },
    [query]
  );
  const getSnapshot = useCallback(
    () => window.matchMedia?.(query).matches ?? false,
    [query]
  );
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

/** 移动端布局（< lg 1024px）—— 与 Layout.tsx 的移动端/桌面端分界一致 */
export function useIsCompact(): boolean {
  return !useMediaQuery('(min-width: 1024px)');
}

/**
 * 矮横屏（iPhone Duo 展开横放 867×594（全屏时约 951×669）、普通 iPhone 横放）。
 * 必须带 landscape：Duo 外屏竖放只有 678px 高，光看高度会误伤。
 * 条件与 index.css 的 `@custom-variant short` 保持一致。
 */
export function useIsShort(): boolean {
  return useMediaQuery(
    '(max-width: 1023.98px) and (max-height: 700px) and (orientation: landscape)'
  );
}
