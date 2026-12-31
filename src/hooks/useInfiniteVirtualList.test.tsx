/** 滚动容器：手机上是 <main>（标题和筛选跟着滚走），电脑上是列表自己 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { renderWithClient } from '@/test/test-utils';
import { mockViewport } from '@/test/viewport';
import { useInfiniteVirtualList } from './useInfiniteVirtualList';

const ROWS = Array.from({ length: 40 }, (_, i) => ({ id: `row-${i}` }));
/** 列表顶部离 <main> 内容顶部 230px，<main> 已经滚了 30px */
const LIST_TOP = 230;
const SCROLLED = 30;

let scrollToTop = () => {};
function List() {
  const { items, listRef, virtualizer, rowOffset, scrollToTop: toTop } = useInfiniteVirtualList({
    queryKey: ['rows'],
    queryFn: async () => ({ data: ROWS, nextCursor: null, hasMore: false }),
    getItemId: (row) => row.id,
    estimateSize: () => 100,
  });
  useEffect(() => {
    scrollToTop = toTop;
  });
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

describe('useInfiniteVirtualList 的滚动容器', () => {
  const scrollTo = vi.fn();
  beforeEach(() => {
    scrollTo.mockReset();
    vi.spyOn(Element.prototype, 'scrollTo').mockImplementation(function (
      this: Element,
      ...args: unknown[]
    ) {
      scrollTo(this.tagName, ...args);
    });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(380);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element
    ) {
      const top = this.getAttribute('data-testid') === 'list' ? LIST_TOP - SCROLLED : 0;
      return { top, left: 0, right: 380, bottom: top + 600, width: 380, height: 600 } as DOMRect;
    });
    vi.spyOn(Element.prototype, 'scrollTop', 'get').mockReturnValue(SCROLLED);
  });
  afterEach(() => vi.restoreAllMocks());

  it('手机：跟着 <main> 滚，行的位置扣掉上面的标题和筛选', async () => {
    mockViewport({ compact: true });
    await show();
    const first = screen.getByText('row-0');
    await waitFor(() => expect(first.dataset.raw).toBe(String(LIST_TOP)));
    expect(first.dataset.start).toBe('0');
    expect(screen.getByText('row-1').dataset.start).toBe('100');
    scrollToTop();
    expect(scrollTo).toHaveBeenLastCalledWith('MAIN', 0, 0);
  });

  it('电脑：列表自己滚', async () => {
    mockViewport({ compact: false });
    await show();
    expect(screen.getByText('row-0').dataset.raw).toBe('0');
    scrollToTop();
    expect(scrollTo).toHaveBeenLastCalledWith('DIV', 0, 0);
  });
});
