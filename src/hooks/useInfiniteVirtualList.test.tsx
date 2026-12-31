/** 滚动容器：手机上是 <main>（标题和筛选跟着滚走），电脑上是列表自己 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { renderWithClient } from '@/test/test-utils';
import { mockViewport } from '@/test/viewport';
import { useInfiniteVirtualList } from './useInfiniteVirtualList';

const ROWS = Array.from({ length: 40 }, (_, i) => ({ id: `row-${i}` }));
/** 列表顶部离 <main> 内容顶部 230px */
const LIST_TOP = 230;
/** 滚动容器已经滚了多远 */
let scrolled = 30;

let setFilter: (filter: string) => void;
function List() {
  const [filter, set] = useState('all');
  const { items, listRef, virtualizer, rowOffset } = useInfiniteVirtualList({
    queryKey: ['rows', filter],
    queryFn: async () => ({ data: ROWS, nextCursor: null, hasMore: false }),
    getItemId: (row) => row.id,
    estimateSize: () => 100,
  });
  useEffect(() => {
    setFilter = set;
  }, []);
  return (
    <main>
      <div>
        {items.length > 0 && (
          <div ref={listRef} data-testid="list">
            {virtualizer.getVirtualItems().map((row) => (
              <p key={row.key} data-start={row.start - rowOffset} data-raw={row.start}>
                {String(row.key)}
              </p>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

const show = async () => {
  renderWithClient(
    <MemoryRouter>
      <List />
    </MemoryRouter>
  );
  await waitFor(() => screen.getByText('row-0'));
};

/** 换到另一个筛选再换回来：回来那次有缓存，列表元素不会重新挂载 */
const switchFilterAndBack = async () => {
  act(() => setFilter('sold'));
  await waitFor(() => screen.getByText('row-0'));
  scrollTo.mockClear();
  act(() => setFilter('all'));
};
const scrollTo = vi.fn();

describe('useInfiniteVirtualList 的滚动容器', () => {
  beforeEach(() => {
    scrollTo.mockReset();
    scrolled = 30;
    vi.spyOn(Element.prototype, 'scrollTo').mockImplementation(function (
      this: Element,
      ...args: unknown[]
    ) {
      scrollTo(this.tagName, ...args);
    });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(5000);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(380);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element
    ) {
      const top = this.getAttribute('data-testid') === 'list' ? LIST_TOP - scrolled : 0;
      return { top, left: 0, right: 380, bottom: top + 600, width: 380, height: 600 } as DOMRect;
    });
    vi.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(() => scrolled);
  });
  afterEach(() => vi.restoreAllMocks());

  it('手机：跟着 <main> 滚，行的位置扣掉上面的标题和筛选', async () => {
    mockViewport({ compact: true });
    await show();
    const first = screen.getByText('row-0');
    await waitFor(() => expect(first.dataset.raw).toBe(String(LIST_TOP)));
    expect(first.dataset.start).toBe('0');
    expect(screen.getByText('row-1').dataset.start).toBe('100');
    // <main> 的位置归 useMainScrollRestoration 管，列表不能动它
    await switchFilterAndBack();
    expect(scrollTo).not.toHaveBeenCalledWith('MAIN', 0, 0);
  });

  it('跨过 1024px 换滚动容器：最上面那一行带过去', async () => {
    let wide = false;
    const listeners = new Set<() => void>();
    vi.spyOn(window, 'matchMedia').mockImplementation(
      () =>
        ({
          matches: wide,
          addEventListener: (_: string, listener: () => void) => listeners.add(listener),
          removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
        }) as unknown as MediaQueryList
    );
    const turn = (to: boolean) => {
      wide = to;
      act(() => listeners.forEach((listener) => listener()));
    };
    scrolled = LIST_TOP + 350; // 第 4 行（row-3）露出下半截
    await show();
    await waitFor(() => expect(screen.getByText('row-3').dataset.start).toBe('300'));
    scrolled = 0; // 新容器从头开始
    turn(true);
    await waitFor(() =>
      expect(scrollTo).toHaveBeenLastCalledWith('DIV', expect.objectContaining({ top: 300 }))
    );

    // 转回去、回到顶部，再转过来：列表还留着刚才的 300，要清掉
    turn(false);
    await waitFor(() => expect(scrollTo.mock.lastCall?.[0]).toBe('MAIN'));
    scrolled = 0;
    fireEvent.scroll(screen.getByRole('main'));
    scrollTo.mockClear();
    turn(true);
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith('DIV', 0, 0));
  });

  it('电脑：列表自己滚，换筛选从头看', async () => {
    mockViewport({ compact: false });
    await show();
    expect(screen.getByText('row-0').dataset.raw).toBe('0');
    await switchFilterAndBack();
    expect(scrollTo).toHaveBeenCalledWith('DIV', 0, 0);
  });
});
