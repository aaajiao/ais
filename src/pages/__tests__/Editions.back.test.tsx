/** 返回时搜索框、筛选和列表要是同一份：它们分别存在历史记录和 URL 里 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { MemoryRouter, Route, Routes, useNavigate, type NavigateFunction } from 'react-router-dom';
import { clearHistoryState } from '@/hooks/useHistoryState';
import { renderWithClient } from '@/test/test-utils';

const asked = vi.hoisted(() => ({ last: { status: '', search: '' } }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/hooks/queries/useEditions', () => ({
  useEditionsQueryFn: (filters: { status: string; search: string }) => {
    asked.last = { status: filters.status, search: filters.search };
    return async () => ({ data: [], nextCursor: null, hasMore: false });
  },
  useEditionStatusCounts: () => ({ data: {} }),
}));

import Editions from '../Editions';

let navigate: NavigateFunction;
function Nav() {
  const nav = useNavigate();
  useEffect(() => {
    navigate = nav;
  });
  return null;
}
const box = () => screen.findByRole<HTMLInputElement>('textbox');
const type = async (text: string) => fireEvent.change(await box(), { target: { value: text } });
const chip = (name: RegExp) => screen.findByRole('option', { name });

describe('版本页返回', () => {
  beforeEach(() => {
    clearHistoryState();
    renderWithClient(
      <MemoryRouter initialEntries={['/', '/editions']}>
        <Nav />
        <Routes>
          <Route path="/editions" element={<Editions />} />
          <Route path="*" element={<p>elsewhere</p>} />
        </Routes>
      </MemoryRouter>
    );
  });
  afterEach(() => vi.restoreAllMocks());

  it('在另一个筛选里搜索过，返回后框里、chip 和列表都变回去', async () => {
    fireEvent.click(await chip(/已售/));
    await type('INV-00');
    await waitFor(() => expect(asked.last).toEqual({ status: 'sold', search: 'INV-00' }));

    act(() => navigate(-1));
    await waitFor(async () => expect((await box()).value).toBe(''));
    expect(asked.last).toEqual({ status: 'all', search: '' });
    expect(await chip(/全部/)).toHaveAttribute('aria-selected', 'true');

    act(() => navigate(1));
    await waitFor(async () => expect((await box()).value).toBe('INV-00'));
    expect(asked.last).toEqual({ status: 'sold', search: 'INV-00' });
  });

  it('打完字马上离开，返回后按框里的字搜', async () => {
    await type('Guard');
    act(() => navigate('/elsewhere')); // 没等到 300ms 的 debounce
    expect(asked.last.search).toBe('');
    act(() => navigate(-1));
    expect((await box()).value).toBe('Guard');
    await waitFor(() => expect(asked.last.search).toBe('Guard'));
  });
});
