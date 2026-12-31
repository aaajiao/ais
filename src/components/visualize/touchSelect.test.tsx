/**
 * 手机上的点击规则，三个图形视图一致：第一下选中并显示名字，不跳转；信息条里的
 * 那一行才打开；手指落在元素旁边也算；再点一次取消。电脑上单击直接打开（各 view
 * 自己的测试覆盖）。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, screen, within } from '@testing-library/react';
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
  afterEach(() => vi.restoreAllMocks());

  it('地层：点方块附近 → 信息条列出这一格的作品 → 点那一行打开', () => {
    renderWithClient(
      <MemoryRouter>
        <StrataView artworks={artworks} editions={editions} history={[]} />
      </MemoryRouter>
    );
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
    renderWithClient(
      <MemoryRouter>
        <MarketsView artworks={artworks} editions={editions} />
      </MemoryRouter>
    );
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
    renderWithClient(
      <MemoryRouter>
        <DiasporaView
          artworks={artworks}
          editions={editions}
          locations={[gallery]}
          history={[]}
        />
      </MemoryRouter>
    );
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
});
