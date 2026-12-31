/** 手机上的顶栏和底部导航：顶栏在滚动区里，底部导航点当前页回到顶部 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { renderWithClient } from '@/test/test-utils';

vi.mock('@/contexts/useAuthContext', () => ({
  useAuthContext: () => ({ user: null, signOut: vi.fn() }),
}));
vi.mock('@/contexts/useThemeContext', () => ({
  useThemeContext: () => ({ resolvedTheme: 'light', toggleTheme: vi.fn() }),
}));
vi.mock('@/hooks/queries/useProfile', () => ({ useProfile: () => ({ artistName: 'aaajiao' }) }));
vi.mock('./ChatSidebar', () => ({ default: () => null }));

import Layout from './Layout';

function Page() {
  const { pathname, search } = useLocation();
  return <p data-testid="page">{pathname + search}</p>;
}
const show = (at: string) =>
  renderWithClient(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="*" element={<Page />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
const main = () => screen.getByRole('main');
const bar = () => document.querySelector<HTMLElement>('nav[data-nav-bar]')!;
const where = () => screen.getByTestId('page').textContent;

describe('Layout（手机）', () => {
  const scrollTo = vi.fn();
  beforeEach(() => {
    scrollTo.mockReset();
    vi.spyOn(Element.prototype, 'scrollTo').mockImplementation(scrollTo);
  });
  afterEach(() => vi.restoreAllMocks());

  it('顶栏在 <main> 里面，跟内容一起滚走；对话页没有顶栏', () => {
    const page = show('/artworks');
    expect(main().querySelector('header')).not.toBeNull();
    // useMainScrollRestoration 只盯着第一个子元素的高度
    expect(main().childElementCount).toBe(1);
    page.unmount();
    show('/chat');
    expect(main().querySelector('header')).toBeNull();
  });

  it('往下滑时底部导航收起，往上滑回来', () => {
    show('/artworks');
    Object.defineProperty(main(), 'scrollHeight', { configurable: true, value: 3000 });
    Object.defineProperty(main(), 'clientHeight', { configurable: true, value: 600 });
    const root = main().closest<HTMLElement>('[data-nav]') ?? bar().parentElement!;
    const swipeTo = (y: number) => {
      fireEvent.touchMove(main());
      main().scrollTop = y;
      fireEvent.scroll(main());
    };
    swipeTo(100);
    swipeTo(400);
    expect(root.dataset.nav).toBe('hidden');
    // 样式靠这个变体（src/index.css），少了它状态变了导航也不动
    expect(bar().className).toContain('nav-hidden:translate-y-full');
    // 对话框的遮罩是 z-50，要盖得住导航，否则外屏上长对话框的保存按钮被挡住
    expect(bar().className).toContain('z-40');
    swipeTo(350);
    expect(root.dataset.nav).toBeUndefined();
  });

  it('点当前页：没在顶部时先回顶部，在顶部时照常导航', () => {
    show('/visualize?view=diaspora');
    const tab = within(bar()).getByText('可视化');
    main().scrollTop = 500;
    fireEvent.click(tab);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(where()).toBe('/visualize?view=diaspora');
    main().scrollTop = 0;
    fireEvent.click(tab);
    expect(where()).toBe('/visualize');
  });

  it('系统设了「减弱动态效果」时，回顶部不带动画', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({
          matches: query.includes('reduced-motion'),
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList
    );
    show('/artworks');
    main().scrollTop = 500;
    fireEvent.click(within(bar()).getByText('作品'));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' });
  });

  it('点别的页直接过去，不管滚到哪里', () => {
    show('/artworks/abc');
    main().scrollTop = 500;
    fireEvent.click(within(bar()).getByText('作品'));
    expect(where()).toBe('/artworks');
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
