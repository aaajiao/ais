/**
 * 断网打开时，手上有缓存就照常显示；"这次没刷新成功"不能把整页换成错误提示。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { screen } from '@testing-library/react';
import { renderWithClient } from '@/test/test-utils';

type Result = { data: unknown; isLoading: boolean; error: unknown };
const results = vi.hoisted(() => ({
  stats: null as unknown,
  updates: null as unknown,
  edition: null as unknown,
}));

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/hooks/queries/useDashboard', () => ({
  useDashboardStats: () => results.stats,
  useRecentUpdates: () => results.updates,
}));
vi.mock('@/hooks/queries/useEditions', () => ({
  useEditionDetail: () => results.edition,
  useEditionHistory: () => ({ data: [], isLoading: false, error: null }),
  useEditionFiles: () => ({ data: [], isLoading: false, error: null }),
}));
vi.mock('@/components/editions/EditionEditDialog', () => ({ default: () => null }));
vi.mock('@/components/editions/EditionInfoCard', () => ({
  EditionInfoCard: () => <p>版本资料</p>,
}));
vi.mock('@/components/editions/HistoryTimeline', () => ({ default: () => null }));
vi.mock('@/components/files/FileUpload', () => ({ default: () => null }));
vi.mock('@/components/files/FileList', () => ({ default: () => null }));

import Dashboard from '../Dashboard';
import EditionDetail from '../EditionDetail';

const offline = new Error('Failed to fetch');
const result = (data: unknown, error: unknown = null): Result => ({
  data,
  isLoading: false,
  error,
});
const show = (page: React.ReactNode) =>
  renderWithClient(<MemoryRouter>{page}</MemoryRouter>);

describe('有缓存时不被错误提示盖住', () => {
  beforeEach(() => {
    results.updates = result([], offline);
  });

  it('首页', () => {
    const stats = {
      totalArtworks: 179, totalEditions: 321, atGallery: 1, inStudio: 2, sold: 3,
      artworks: 179, editions: 321, inStock: 2, consigned: 1,
    };
    results.stats = result(stats, offline);
    const page = show(<Dashboard />);
    expect(screen.queryByText('Failed to fetch')).toBeNull();
    page.unmount();

    results.stats = result(undefined, offline);
    show(<Dashboard />);
    expect(screen.getByText('Failed to fetch')).toBeInTheDocument();
  });

  it('版本详情：没刷新成功照常显示；没有缓存，或版本已经不在了，才报错', () => {
    const edition = {
      id: 'e1', artwork_id: 'a1', edition_type: 'unique', edition_number: null, status: 'sold',
      artwork: { id: 'a1', title_en: 'Guard', title_cn: null },
    };
    results.edition = result(edition, offline);
    const cached = show(<EditionDetail />);
    expect(screen.getByText('版本资料')).toBeInTheDocument();
    cached.unmount();

    results.edition = result(undefined, offline);
    const none = show(<EditionDetail />);
    expect(screen.getByText('Failed to fetch')).toBeInTheDocument();
    none.unmount();

    results.edition = result(edition, Object.assign(new Error('0 rows'), { code: 'PGRST116' }));
    show(<EditionDetail />);
    expect(screen.getByText('0 rows')).toBeInTheDocument();
  });
});
