import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useEffect, useRef } from 'react';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { BELOW_APP_BAR, useMainScrollRestoration } from './useMainScrollRestoration';

let navigate: NavigateFunction;

function Shell() {
  const ref = useRef<HTMLElement>(null);
  useMainScrollRestoration(ref);
  const nav = useNavigate();
  useEffect(() => {
    navigate = nav;
  });
  return (
    <main ref={ref}>
      <div>
        <header data-app-bar>aaajiao</header>
        content
      </div>
    </main>
  );
}

const main = () => screen.getByRole('main');
const scrollTo = (y: number) => {
  main().scrollTop = y;
  fireEvent.scroll(main());
};
const go = (to: string, replace = false) => act(() => navigate(to, { replace }));

/** 触发内容尺寸变化 */
let resize = () => {};
class FakeResizeObserver {
  constructor(callback: () => void) {
    resize = callback;
  }
  observe() {}
  disconnect() {
    resize = () => {};
  }
}

describe('useMainScrollRestoration', () => {
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    render(
      <MemoryRouter initialEntries={['/list']}>
        <Shell />
      </MemoryRouter>
    );
  });

  it('点进新页面从顶部开始，返回时回到原来的位置', () => {
    scrollTo(1500);
    go('/detail');
    expect(main().scrollTop).toBe(0);
    scrollTo(300);
    act(() => navigate(-1));
    expect(main().scrollTop).toBe(1500);
    // 前进也一样
    act(() => navigate(1));
    expect(main().scrollTop).toBe(300);
  });

  it('只换查询参数（replace）不动，之后返回仍是换之前滚到的位置', () => {
    scrollTo(800);
    go('/list?t=2019', true);
    expect(main().scrollTop).toBe(800);
    go('/detail');
    act(() => navigate(-1));
    expect(main().scrollTop).toBe(800);
  });

  it('切吸顶选项卡：停在顶栏下面，本来就没滚过顶栏的不动', () => {
    const bar = main().querySelector('header')!;
    Object.defineProperty(bar, 'offsetHeight', { configurable: true, value: 65 });
    const switchTab = (to: string) => act(() => navigate(to, { state: BELOW_APP_BAR }));
    scrollTo(900);
    switchTab('/list?view=b');
    expect(main().scrollTop).toBe(65);
    scrollTo(20);
    switchTab('/list?view=c');
    expect(main().scrollTop).toBe(20);
    act(() => navigate(-2));
    expect(main().scrollTop).toBe(900);
    // Duo 展开全屏：选项卡停在离顶 37px 的地方，少滚这一截
    bar.style.setProperty('scroll-margin-bottom', '37px');
    switchTab('/list?view=b');
    expect(main().scrollTop).toBe(28);
    bar.style.removeProperty('scroll-margin-bottom');
    // 电脑上顶栏不显示，照旧回顶部
    Object.defineProperty(bar, 'offsetHeight', { configurable: true, value: 0 });
    switchTab('/list?view=b');
    expect(main().scrollTop).toBe(0);
  });

  it('切选项卡后开合手机：顶栏高度变了，跟着停到新位置；用户滚过就不动', async () => {
    const bar = main().querySelector('header')!;
    const setHeight = (value: number) =>
      Object.defineProperty(bar, 'offsetHeight', { configurable: true, value });
    const fold = async (height: number) => {
      setHeight(height);
      window.dispatchEvent(new Event('resize'));
      await new Promise((resolve) => requestAnimationFrame(resolve));
    };
    setHeight(65);
    scrollTo(900);
    act(() => navigate('/list?view=b', { state: BELOW_APP_BAR }));
    await fold(45);
    expect(main().scrollTop).toBe(45);
    main().dispatchEvent(new Event('touchmove'));
    scrollTo(300);
    await fold(65);
    expect(main().scrollTop).toBe(300);
  });

  it('replace 到另一个页面也从顶部开始', () => {
    scrollTo(800);
    go('/other', true);
    expect(main().scrollTop).toBe(0);
  });

  it('恢复后内容重排把位置带走（滚动锚定）→ 放回去；用户一动就不再管', () => {
    scrollTo(1500);
    go('/detail');
    act(() => navigate(-1));
    scrollTo(2034);
    resize();
    expect(main().scrollTop).toBe(1500);
    fireEvent.touchStart(main());
    scrollTo(1700);
    resize();
    expect(main().scrollTop).toBe(1700);
    go('/detail');
    act(() => navigate(-1));
    expect(main().scrollTop).toBe(1700);
  });
});
