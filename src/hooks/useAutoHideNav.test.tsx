import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useEffect, useRef } from 'react';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { useAutoHideNav } from './useAutoHideNav';

let navigate: NavigateFunction;

function Shell() {
  const shellRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  useAutoHideNav(mainRef, shellRef);
  const nav = useNavigate();
  useEffect(() => {
    navigate = nav;
  });
  return (
    <div ref={shellRef} data-testid="shell">
      <main ref={mainRef}>
        <input aria-label="search" />
      </main>
      <nav data-nav-bar>
        <a href="/x">tab</a>
      </nav>
    </div>
  );
}

const main = () => screen.getByRole('main');
const hidden = () => screen.getByTestId('shell').dataset.nav === 'hidden';
/** 内容 3000，视口 600，能滚到 2400 */
const END = 2400;
const scrollTo = (y: number) => {
  main().scrollTop = y;
  fireEvent.scroll(main());
};
/** 手指拖着滚：每一步都先有 touchmove */
const swipeTo = (...ys: number[]) => {
  for (const y of ys) {
    fireEvent.touchMove(main());
    scrollTo(y);
  }
};
const go = (to: string, replace = false) => act(() => navigate(to, { replace }));

describe('useAutoHideNav', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    render(
      <MemoryRouter initialEntries={['/list']}>
        <Shell />
      </MemoryRouter>
    );
    Object.defineProperty(main(), 'scrollHeight', { configurable: true, value: END + 600 });
    Object.defineProperty(main(), 'clientHeight', { configurable: true, value: 600 });
  });
  afterEach(() => vi.useRealTimers());

  it('往下滑收起，往上轻滑放回来', () => {
    swipeTo(60, 100, 200);
    expect(hidden()).toBe(true);
    swipeTo(195);
    expect(hidden()).toBe(true); // 手指小抖动不算
    swipeTo(185);
    expect(hidden()).toBe(false);
  });

  it('刚离开顶部一点点不收', () => {
    swipeTo(10, 30, 45);
    expect(hidden()).toBe(false);
  });

  it('惯性滚动也算手指滚的；停下之后的程序滚动不算', () => {
    swipeTo(30);
    scrollTo(120);
    scrollTo(240);
    expect(hidden()).toBe(true);
    swipeTo(200);
    expect(hidden()).toBe(false);
    vi.advanceTimersByTime(300);
    // 选中后把元素滚出来、内容变高时的滚动锚定
    scrollTo(300);
    scrollTo(500);
    expect(hidden()).toBe(false);
  });

  it('滑到底放回来，离底很近时不收', () => {
    swipeTo(100, 1000);
    expect(hidden()).toBe(true);
    swipeTo(END);
    expect(hidden()).toBe(false);
    swipeTo(END - 5);
    swipeTo(END - 100, END - 50);
    expect(hidden()).toBe(false);
  });

  it('内容变短、再也滚不动时放回来，不管是谁带来的滚动', () => {
    swipeTo(100, 1000);
    expect(hidden()).toBe(true);
    vi.advanceTimersByTime(300);
    // 筛选后只剩几条：浏览器把位置夹到新的末尾，只发一次 scroll
    Object.defineProperty(main(), 'scrollHeight', { configurable: true, value: 700 });
    scrollTo(100);
    expect(hidden()).toBe(false);
  });

  it('程序滚回顶部（点当前选项卡、Home 键）也放回来', () => {
    swipeTo(100, 1000);
    vi.advanceTimersByTime(300);
    scrollTo(0);
    expect(hidden()).toBe(false);
  });

  it('点返回时手指动了一下：恢复位置的滚动不算手指滚的', () => {
    swipeTo(100, 1000);
    go('/detail');
    fireEvent.touchMove(main());
    act(() => navigate(-1));
    scrollTo(1000);
    expect(hidden()).toBe(false);
  });

  it('换页放回来；只改查询参数的 replace 不动', () => {
    swipeTo(100, 400);
    go('/list?t=2019', true);
    expect(hidden()).toBe(true);
    go('/list?view=markets');
    expect(hidden()).toBe(false);
    swipeTo(500, 700);
    expect(hidden()).toBe(true);
    go('/detail');
    expect(hidden()).toBe(false);
  });

  it('键盘焦点进到收起的导航里时放回来；进到页面里不管', () => {
    swipeTo(100, 400);
    fireEvent.focusIn(screen.getByLabelText('search'));
    expect(hidden()).toBe(true);
    fireEvent.focusIn(screen.getByText('tab'));
    expect(hidden()).toBe(false);
  });

  it('转屏或开合后放回来', () => {
    swipeTo(100, 400);
    fireEvent(window, new Event('resize'));
    expect(hidden()).toBe(false);
  });
});
