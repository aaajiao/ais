import { vi } from 'vitest';

/**
 * 让 useIsCompact / useIsShort 返回指定布局。happy-dom 默认按桌面端（≥1024px）处理。
 * 在 afterEach 里 `vi.restoreAllMocks()` 还原。
 */
export function mockViewport({ compact, short = false }: { compact: boolean; short?: boolean }) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
    const matches = query.includes('max-height')
      ? short
      : query.includes('min-width')
        ? !compact
        : false;
    return {
      matches,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    } as unknown as MediaQueryList;
  });
}

/** 所有元素都量成同一个尺寸（happy-dom 不排版，默认全是 0） */
export function mockElementRect(width: number, height: number) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    width,
    height,
    toJSON: () => ({}),
  } as DOMRect);
}
