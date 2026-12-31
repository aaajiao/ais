/**
 * 手机上的点击规则，三个图形视图一致：第一下选中并显示名字，不跳转；信息条里的
 * 那一行才打开；手指落在元素旁边也算；再点一次取消。电脑上单击直接打开（各 view
 * 自己的测试覆盖）；≥1024px 没有贴底的信息条，手指点也直接打开。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { renderWithClient } from '@/test/test-utils';
import { mockViewport } from '@/test/viewport';
import type {
  VizArtwork,
  VizEdition,
  VizLocation,
} from '@/hooks/queries/useVisualizationData';
import DiasporaView from './DiasporaView';
import MarketsView from './MarketsView';
import StrataView from './StrataView';

const navigate = vi.fn();
vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual<typeof import('react-router-dom')>('react-router-dom')),
  useNavigate: () => navigate,
}));

const artwork = (id: string, year: string): VizArtwork => ({
  id,
  title_en: `Work ${id}`,
  title_cn: null,
  year,
  type: 'Video',
  thumbnail_url: null,
  edition_total: 1,
  ap_total: 0,
  is_unique: false,
  created_at: '2020-01-01T00:00:00Z',
});
const sale = (id: string, artworkId: string, price: number, date: string): VizEdition => ({
  id,
  artwork_id: artworkId,
  inventory_number: `INV-${id}`,
  edition_type: 'numbered',
  edition_number: 1,
  status: 'sold',
  location_id: 'gallery',
  sale_price: price,
  sale_currency: 'USD',
  sale_date: date,
  buyer_name: null,
  created_at: '2020-01-01T00:00:00Z',
});
const artworks = [artwork('a1', '2012'), artwork('a2', '2018')];
const editions = [
  sale('e1', 'a1', 5000, '2014-03-01'),
  sale('e2', 'a2', 9000, '2020-06-01'),
];
const gallery: VizLocation = {
  id: 'gallery',
  name: 'Tabula Rasa',
  type: 'gallery',
  city: 'Beijing',
  country: 'China',
};

const renderStrata = () =>
  renderWithClient(
    <MemoryRouter>
      <StrataView artworks={artworks} editions={editions} history={[]} />
    </MemoryRouter>
  );
const renderMarkets = () =>
  renderWithClient(
    <MemoryRouter>
      <MarketsView artworks={artworks} editions={editions} />
    </MemoryRouter>
  );
const diaspora = { artworks, editions, locations: [gallery], history: [] };
const renderDiaspora = () =>
  renderWithClient(
    <MemoryRouter>
      <DiasporaView {...diaspora} />
    </MemoryRouter>
  );

/** 手指点在 (x, y)；click 落在 hit 上，坐标故意给错（浏览器会挪动它） */
function tap(x: number, y: number, hit: Element) {
  fireEvent.pointerDown(hit, { pointerType: 'touch', clientX: x, clientY: y });
  fireEvent.click(hit, { clientX: 0, clientY: 0, detail: 1 });
}
const num = (el: Element, name: string) => Number(el.getAttribute(name));
const dock = () => screen.getByTestId('visualize-info');
const isDocked = () => dock().hasAttribute('data-docked');

describe('手机：先选中，再打开', () => {
  beforeEach(() => {
    navigate.mockClear();
    mockViewport({ compact: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('地层：点方块附近 → 信息条列出这一格的作品 → 点那一行打开', () => {
    renderStrata();
    const block = screen.getByRole('button', { name: /Work a1/ });
    const rect = block.querySelector('rect')!;
    const at = [num(rect, 'x') - 6, num(rect, 'y') + 3] as const;
    tap(...at, block);
    expect(navigate).not.toHaveBeenCalled();
    expect(isDocked()).toBe(true);
    const row = within(screen.getByTestId('strata-cell-panel')).getByRole('button', {
      name: /Work a1/,
    });
    fireEvent.click(row);
    expect(navigate).toHaveBeenCalledWith('/artworks/a1');
    tap(...at, block.closest('svg')!);
    expect(isDocked()).toBe(false);
  });

  it('市场：点圆附近 → 信息条显示作品和价格 → 点那一行打开', () => {
    renderMarkets();
    const circle = screen.getAllByTestId('markets-dot')[0].querySelector('circle')!;
    const at = [num(circle, 'cx') + num(circle, 'r') + 10, num(circle, 'cy')] as const;
    tap(...at, circle.closest('svg')!);
    expect(navigate).not.toHaveBeenCalled();
    expect(isDocked()).toBe(true);
    expect(dock()).toHaveTextContent(/Work a[12]/);
    fireEvent.click(screen.getByTestId('markets-open-edition'));
    expect(navigate).toHaveBeenCalledWith(expect.stringMatching(/^\/editions\/e[12]$/));
  });

  it('流散：点机构节点 → 贴底卡片显示名字；点空白取消', () => {
    renderDiaspora();
    const node = screen.getByTestId('constellation-location-gallery');
    const [, x, y] = /translate\((\S+) (\S+)\)/.exec(
      node.querySelector('path')!.getAttribute('transform')!
    )!;
    tap(Number(x) + 12, Number(y), node);
    expect(node).toHaveAttribute('aria-pressed', 'true');
    expect(navigate).not.toHaveBeenCalled();
    expect(isDocked()).toBe(true);
    expect(dock()).toHaveTextContent('Tabula Rasa');
    tap(3, 3, node.closest('svg')!);
    expect(node).toHaveAttribute('aria-pressed', 'false');
    expect(isDocked()).toBe(false);
  });

  it('信息条弹在手指下面：双击的第二下要落在图上，不能点开某一行', () => {
    vi.useFakeTimers();
    renderStrata();
    const block = screen.getByRole('button', { name: /Work a1/ });
    const rect = block.querySelector('rect')!;
    tap(num(rect, 'x') + 2, num(rect, 'y') + 2, block);
    expect(dock()).toHaveClass('pointer-events-none');
    act(() => vi.advanceTimersByTime(300)); // 双击的间隔
    expect(dock()).toHaveClass('pointer-events-none');
    act(() => vi.advanceTimersByTime(100));
    expect(dock()).not.toHaveClass('pointer-events-none');
  });

  it('选中的东西被信息条盖住：等双击的时间过了，再把页面往上滚，露出来', () => {
    vi.useFakeTimers();
    const scrollBy = vi.fn();
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element
    ) {
      const isDock = this.hasAttribute('data-docked');
      const top = isDock ? 500 : 480;
      return {
        left: 0, right: 350, width: 350, height: 100, x: 0, y: top, top, bottom: top + 100,
      } as DOMRect;
    });
    renderWithClient(
      <MemoryRouter>
        <main ref={(el) => void (el && (el.scrollBy = scrollBy))}>
          <DiasporaView {...diaspora} />
        </main>
      </MemoryRouter>
    );
    const node = screen.getByTestId('constellation-location-gallery');
    const [, x, y] = /translate\((\S+) (\S+)\)/.exec(
      node.querySelector('path')!.getAttribute('transform')!
    )!;
    tap(Number(x), Number(y) + 480, node);
    expect(isDocked()).toBe(true);
    act(() => vi.advanceTimersByTime(300));
    expect(scrollBy).not.toHaveBeenCalled(); // 马上滚的话，图会从手指下面滑走
    act(() => vi.advanceTimersByTime(100));
    // 选中的底边 580 + 12px 空隙 - 信息条顶边 500
    expect(scrollBy).toHaveBeenCalledWith({ top: 92, behavior: 'smooth' });
  });
});

describe('页面滚动归浏览器', () => {
  afterEach(() => vi.restoreAllMocks());

  it('touch-action 设在最外层：竖着滑滚页面，横着滑拖时间轴', () => {
    mockViewport({ compact: true });
    const strata = renderStrata();
    expect(strata.container.querySelector('svg[role="img"]')).toHaveStyle({
      touchAction: 'pan-y pinch-zoom',
    });
    strata.unmount();
    const markets = renderMarkets();
    expect(markets.container.querySelector('svg[role="img"]')).toHaveStyle({
      touchAction: 'pan-y pinch-zoom',
    });
    markets.unmount();
    // 流散自己处理捏合
    renderDiaspora();
    const surface = document.querySelector('svg[role="img"]')!.parentElement;
    expect(surface).toHaveStyle({ touchAction: 'pan-y' });
  });
});

describe('≥1024px（iPad 横屏、触屏笔记本）', () => {
  beforeEach(() => {
    navigate.mockClear();
    mockViewport({ compact: false });
  });
  afterEach(() => vi.restoreAllMocks());

  it('手指点一下就打开，跟鼠标一样', () => {
    const strata = renderStrata();
    tap(0, 0, screen.getByRole('button', { name: /Work a1/ }));
    expect(navigate).toHaveBeenLastCalledWith('/artworks/a1');
    strata.unmount();
    renderMarkets();
    tap(0, 0, screen.getAllByTestId('markets-dot')[0]);
    expect(navigate).toHaveBeenLastCalledWith(expect.stringMatching(/^\/editions\/e[12]$/));
  });

  it('手指点过之后，鼠标悬停照样显示；手指点出来的 mouseenter 不算悬停', () => {
    renderMarkets();
    const dot = screen.getAllByTestId('markets-dot')[0];
    fireEvent.pointerDown(dot, { pointerType: 'touch' });
    fireEvent.mouseEnter(dot);
    expect(dock()).not.toHaveTextContent(/INV-/);
    fireEvent.pointerMove(dot, { pointerType: 'mouse' });
    fireEvent.mouseEnter(dot);
    expect(dock()).toHaveTextContent(/INV-e[12]/);
    fireEvent.mouseLeave(dot);
    expect(dock()).not.toHaveTextContent(/INV-/);
  });

  it('作品在回收站里：只显示编号，不显示一串 id', () => {
    renderWithClient(
      <MemoryRouter>
        <MarketsView artworks={artworks} editions={[...editions, sale('e3', 'deleted-uuid', 7000, '2021-01-01')]} />
      </MemoryRouter>
    );
    const orphan = screen
      .getAllByTestId('markets-dot')
      .find((el) => /INV-e3/.test(el.getAttribute('aria-label') ?? ''))!;
    fireEvent.mouseEnter(orphan);
    expect(dock()).toHaveTextContent('INV-e3');
    expect(dock()).not.toHaveTextContent('deleted-uuid');
    expect(orphan.getAttribute('aria-label')).not.toContain('deleted-uuid');
  });

  it('时间轴和播放按钮排在图形前面：键盘不用走完所有方块', () => {
    for (const render of [renderStrata, renderMarkets]) {
      const { container, unmount } = render();
      const stops = Array.from(
        container.querySelectorAll('input[type="range"], button, [role="button"]')
      );
      const slider = stops.findIndex((el) => el.matches('input'));
      const firstShape = stops.findIndex((el) => el.closest('svg[role="img"]') && !el.matches('input'));
      expect(slider).toBeGreaterThanOrEqual(0);
      expect(slider).toBeLessThan(firstShape);
      unmount();
    }
  });
});
