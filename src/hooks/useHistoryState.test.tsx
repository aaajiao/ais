import { describe, expect, it } from 'vitest';
import { useEffect } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate, type NavigateFunction } from 'react-router-dom';
import { useHistoryRecord, useHistoryState } from './useHistoryState';

let navigate: NavigateFunction;
function Nav() {
  const nav = useNavigate();
  useEffect(() => {
    navigate = nav;
  });
  return null;
}
function List() {
  const [n, setN] = useHistoryState('n', 0);
  const record = useHistoryRecord<number>('cam');
  return (
    <>
      <button type="button" onClick={() => setN((v) => v + 1)}>{`n=${n}`}</button>
      <button type="button" onClick={() => record.save(7)}>{`cam=${record.initial ?? '-'}`}</button>
    </>
  );
}

describe('useHistoryState / useHistoryRecord', () => {
  it('离开再返回还在；重新点进来是初始值；replace 换参数不丢', () => {
    render(
      <MemoryRouter initialEntries={['/list']}>
        <Nav />
        <Routes>
          <Route path="/list" element={<List />} />
          <Route path="/detail" element={<p>detail</p>} />
        </Routes>
      </MemoryRouter>
    );
    fireEvent.click(screen.getByText('n=0'));
    fireEvent.click(screen.getByText('cam=-'));
    act(() => navigate('/list?t=1', { replace: true }));
    expect(screen.getByText('n=1')).toBeInTheDocument();

    act(() => navigate('/detail'));
    act(() => navigate(-1));
    expect(screen.getByText('n=1')).toBeInTheDocument();
    expect(screen.getByText('cam=7')).toBeInTheDocument();

    act(() => navigate('/detail'));
    act(() => navigate('/list'));
    expect(screen.getByText('n=0')).toBeInTheDocument();
    expect(screen.getByText('cam=-')).toBeInTheDocument();
  });

  it('同一页面的两条记录各有各的值：组件没卸载，返回也要换回去', () => {
    render(
      <MemoryRouter initialEntries={['/list?case=two']}>
        <Nav />
        <Routes>
          <Route path="/list" element={<List />} />
        </Routes>
      </MemoryRouter>
    );
    const button = () => screen.getByText(/^n=/);
    const before = button().textContent;
    act(() => navigate('/list?status=sold'));
    expect(button().textContent).toBe(before); // 换筛选不丢搜索词
    fireEvent.click(button());
    const after = button().textContent;
    expect(after).not.toBe(before);
    act(() => navigate(-1));
    expect(button().textContent).toBe(before);
    act(() => navigate(1));
    expect(button().textContent).toBe(after);
  });
});
