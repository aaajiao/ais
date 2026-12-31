/**
 * 横放的手机和电脑上「编辑」按钮在页面最后：点它的时候，表单的开头要回到屏幕里。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithClient } from '@/test/test-utils';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/hooks/queries/useArtworks', () => ({
  useArtworkDetail: () => ({
    data: { id: 'a1', title_en: 'Guard', title_cn: null, thumbnail_url: null },
    isLoading: false,
    error: null,
  }),
}));
vi.mock('@/hooks/queries/useArtworkTypes', () => ({ useArtworkTypes: () => ({ data: [] }) }));
vi.mock('@/hooks/queries/useEditions', () => ({
  useEditionsByArtwork: () => ({ data: [], isLoading: false }),
}));
vi.mock('@/components/export/ExportDialog', () => ({ default: () => null }));

import ArtworkDetail from '../ArtworkDetail';

/** 打开页面，滚到 scrollTop，点「编辑」，返回点完以后的位置 */
function editAt(scrollTop: number) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    // 卡片在内容的 100px 处，<main> 贴着屏幕顶
    return { top: this.tagName === 'MAIN' ? 0 : 100 - scrollTop } as DOMRect;
  });
  renderWithClient(
    <MemoryRouter>
      <main>
        <ArtworkDetail />
      </main>
    </MemoryRouter>,
  );
  const main = screen.getByRole('main');
  main.scrollTop = scrollTop;
  const edit = document.querySelector('.lucide-pencil')!.closest('button')!;
  fireEvent.click(edit);
  expect(screen.getByDisplayValue('Guard')).toBeInTheDocument();
  return main.scrollTop;
}

describe('作品详情：开始编辑', () => {
  afterEach(() => vi.restoreAllMocks());

  it('表单开头已经滚出去了：回到页面开头', () => {
    expect(editAt(400)).toBe(0);
  });

  it('表单开头还看得见：不动', () => {
    expect(editAt(40)).toBe(40);
  });
});
