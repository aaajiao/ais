import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { screen, fireEvent } from '@testing-library/react';
import { renderWithClient } from '@/test/test-utils';
import { mockViewport } from '@/test/viewport';
import TerminalView from './TerminalView';
import type {
  VizArtwork,
  VizEdition,
  VizLocation,
} from '@/hooks/queries/useVisualizationData';

// Mock react-router-dom useNavigate
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>(
    'react-router-dom'
  );
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// ─── Test fixtures ────────────────────────────────────────────────────────────

const fakeArtwork: VizArtwork = {
  id: 'artwork-1',
  title_en: 'Test Artwork',
  title_cn: '测试作品',
  year: '2024',
  type: 'Installation',
  thumbnail_url: null,
  edition_total: 3,
  ap_total: 1,
  is_unique: false,
  created_at: '2024-01-01T00:00:00Z',
};

const fakeArtwork2: VizArtwork = {
  id: 'artwork-2',
  title_en: 'Another',
  title_cn: '另一作品',
  year: '2023',
  type: 'Video',
  thumbnail_url: null,
  edition_total: 2,
  ap_total: 0,
  is_unique: false,
  created_at: '2023-01-01T00:00:00Z',
};

const fakeLocation: VizLocation = {
  id: 'loc-1',
  name: 'Studio Shanghai',
  type: 'studio',
  city: 'Shanghai',
  country: 'China',
};

const fakeEditions: VizEdition[] = [
  {
    id: 'edition-1',
    artwork_id: 'artwork-1',
    inventory_number: 'AAJ-2024-001',
    edition_type: 'numbered',
    edition_number: 1,
    status: 'sold',
    location_id: 'loc-1',
    sale_price: 5000,
    sale_currency: 'USD',
    sale_date: '2024-06-01',
    buyer_name: 'Buyer A',
    created_at: '2024-01-01T00:00:00Z',
  },
  {
    id: 'edition-2',
    artwork_id: 'artwork-2',
    inventory_number: 'AAJ-2023-001',
    edition_type: 'numbered',
    edition_number: 1,
    status: 'in_studio',
    location_id: 'loc-1',
    sale_price: null,
    sale_currency: null,
    sale_date: null,
    buyer_name: null,
    created_at: '2023-01-01T00:00:00Z',
  },
];

function renderTerminal(
  overrides: Partial<{
    artworks: VizArtwork[];
    editions: VizEdition[];
    locations: VizLocation[];
    fetchedAt: string;
    selectedArtworkId: string | null;
  }> = {}
) {
  const props = {
    artworks: [fakeArtwork, fakeArtwork2],
    editions: fakeEditions,
    locations: [fakeLocation],
    fetchedAt: '2026-05-12T00:00:00Z',
    ...overrides,
  };
  return renderWithClient(
    <MemoryRouter>
      <TerminalView {...props} />
    </MemoryRouter>
  );
}

describe('TerminalView a11y & responsive', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
  });

  it('每个数据行用 role=button 渲染并可用键盘聚焦', () => {
    renderTerminal();

    // 找到 AAJ-2024-001 所在行（role=button）
    const row = screen.getByRole('button', { name: /AAJ-2024-001/ });
    expect(row).toBeInTheDocument();
    expect(row.tagName).toBe('SPAN'); // 用 span + role 保留 <pre> 等宽布局
    expect(row).toHaveAttribute('tabIndex', '0');
  });

  it('点击数据行 → navigate 到 /editions/{id}', () => {
    renderTerminal();

    const row = screen.getByRole('button', { name: /AAJ-2024-001/ });
    fireEvent.click(row);

    expect(mockNavigate).toHaveBeenCalledWith('/editions/edition-1');
  });

  it('键盘 Enter 触发 navigate', () => {
    renderTerminal();

    const row = screen.getByRole('button', { name: /AAJ-2024-001/ });
    fireEvent.keyDown(row, { key: 'Enter' });

    expect(mockNavigate).toHaveBeenCalledWith('/editions/edition-1');
  });

  it('键盘 Space 触发 navigate', () => {
    renderTerminal();

    const row = screen.getByRole('button', { name: /AAJ-2024-001/ });
    fireEvent.keyDown(row, { key: ' ' });

    expect(mockNavigate).toHaveBeenCalledWith('/editions/edition-1');
  });

  it('其他按键不触发 navigate', () => {
    renderTerminal();

    const row = screen.getByRole('button', { name: /AAJ-2024-001/ });
    fireEvent.keyDown(row, { key: 'Tab' });
    fireEvent.keyDown(row, { key: 'a' });

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('分组标题用 heading role 且装饰字符 aria-hidden', () => {
    renderTerminal();

    // 切到 by status —— 用精确匹配避免匹中数据行 aria-label 里的 "Status"
    const statusChip = screen.getByRole('button', { name: /^(按状态|Status)$/ });
    fireEvent.click(statusChip);

    // 找出 heading 节点（aria-label 形如 "按状态: 已售 (1)" / "Status: sold (1)"，
    // groupBy label 走 visualize i18n，status enum 走 status namespace）
    const headings = screen.getAllByRole('heading', { level: 3 });
    expect(headings.length).toBeGreaterThan(0);

    // groupBy label 必须出现在 aria-label 里（中英任一匹配）
    const groupedHeadings = headings.filter((h) =>
      /按状态|Status/.test(h.getAttribute('aria-label') ?? '')
    );
    expect(groupedHeadings.length).toBeGreaterThan(0);

    // 装饰字符 ╭─ / ╮ 应被 aria-hidden 包裹
    const deco = groupedHeadings[0].querySelectorAll('[aria-hidden="true"]');
    expect(deco.length).toBeGreaterThan(0);
  });

  it('手机上只有一档字号（折叠 / 展开时行高不变），桌面端 text-xs', () => {
    const { container } = renderTerminal();
    const pre = container.querySelector('pre');
    expect(pre?.className).toContain('text-[11px]');
    expect(pre?.className).toContain('lg:text-xs');
    // 不能有 sm: / md: 的中间档
    expect(pre?.className).not.toMatch(/\b(sm|md):/);
  });

  it('说明文字只出现一次，提示符只有一个 $', () => {
    const { container } = renderTerminal();
    expect(screen.getAllByText(/系统输出当作艺术对象|System output as art object/)).toHaveLength(1);
    expect(container.querySelector('pre')?.textContent).toMatch(/^\$ archive list/);
  });

  it('可见列名是英文（跟数据对齐），读屏的列名仍是当前语言', () => {
    const { container } = renderTerminal();
    expect(container.querySelector('pre')?.textContent).toMatch(
      /year\s+type\s+inv\s+ed\s+status\s+location\s+price/
    );
    expect(
      screen.getByRole('button', { name: /编号 AAJ-2024-001/ })
    ).toBeInTheDocument();
  });

  it('分组在离开再返回（同一条历史记录）后还在', () => {
    const first = renderTerminal();
    fireEvent.click(screen.getByRole('button', { name: /^(按状态|Status)$/ }));
    first.unmount();
    renderTerminal();
    expect(screen.getByRole('button', { name: /^(按状态|Status)$/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getAllByRole('heading', { level: 3 }).length).toBeGreaterThan(0);
  });

  it('量的是外框，不是 <pre>：横向滚动时 <pre> 被内容撑宽，不会又当成"放得下"', () => {
    mockViewport({ compact: true });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element
    ) {
      // 100 个字符 660px；外框 200px 只放得下 30 个；<pre> 自己已经被撑到 900px
      const width = this.tagName === 'PRE' ? 900 : this.tagName === 'SPAN' ? 660 : 200;
      return { width, height: 20, x: 0, y: 0, left: 0, top: 0, right: width, bottom: 20 } as DOMRect;
    });
    const { container } = renderTerminal();
    expect(container.querySelector('pre')!.className).toContain('w-max');
    vi.restoreAllMocks();
  });

  it('占满宽度时把零头摊进字距；横线不加字距，按宽度裁而不是数字符', () => {
    mockViewport({ compact: true });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element
    ) {
      // 一个字符 6.6px；外框 333px = 50 个字符，还剩 3px
      const width = this.tagName === 'SPAN' ? 660 : 333;
      return { width, height: 20, x: 0, y: 0, left: 0, top: 0, right: width, bottom: 20 } as DOMRect;
    });
    const { container } = renderTerminal();
    fireEvent.click(screen.getByRole('button', { name: '按状态' }));
    const pre = container.querySelector('pre')!;
    expect(parseFloat(pre.style.letterSpacing)).toBeCloseTo(3 / 50, 5);
    const rules = [...pre.querySelectorAll('span[aria-hidden="true"]')].filter((el) =>
      /^─{10,}$/.test(el.textContent!)
    );
    // 列名下面、表尾各一条，两个分组标题各一条
    expect(rules).toHaveLength(4);
    for (const rule of rules) {
      expect(rule.className).toContain('overflow-hidden');
      expect(rule.className).toContain('tracking-normal');
    }
    vi.restoreAllMocks();
  });

  it('row.id 为空时不渲染为 button（防御）', () => {
    const brokenEdition: VizEdition = {
      ...fakeEditions[0],
      id: '',
      inventory_number: 'BROKEN-001',
    };
    renderTerminal({ editions: [brokenEdition] });

    // 不存在 role=button 行命中 BROKEN-001
    expect(
      screen.queryByRole('button', { name: /BROKEN-001/ })
    ).toBeNull();
  });

  it('separator 分隔线（连续 ─）对 SR 隐藏', () => {
    const { container } = renderTerminal();

    // 找 aria-hidden 的 separator span
    const hiddenSpans = container.querySelectorAll(
      'pre span[aria-hidden="true"]'
    );
    // 至少 2 条 separator 线 + 分组装饰（none 时无组装饰，仅 2 separator）
    expect(hiddenSpans.length).toBeGreaterThanOrEqual(2);
  });

  // ─── Phase 2: M3a selection ─────────────────────────────────────────────

  it('selectedArtworkId 设置时该 artwork 对应行渲染 selection highlight (data-selected + testid)', () => {
    const { container } = renderTerminal({ selectedArtworkId: 'artwork-1' });
    // edition-1 属于 artwork-1
    expect(
      container.querySelector('[data-testid="terminal-selected-row-edition-1"]')
    ).not.toBeNull();
    // edition-2 属于 artwork-2，不被高亮
    expect(
      container.querySelector('[data-testid="terminal-selected-row-edition-2"]')
    ).toBeNull();
  });

  it('selectedArtworkId 为 null 时不渲染任何 selection highlight', () => {
    const { container } = renderTerminal({ selectedArtworkId: null });
    expect(
      container.querySelector('[data-testid^="terminal-selected-row-"]')
    ).toBeNull();
  });
});
