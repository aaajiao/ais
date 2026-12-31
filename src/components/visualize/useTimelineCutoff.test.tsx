import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useTimelineCutoff } from './useTimelineCutoff';

const YEARS = [2010, 2015, 2020];

function setup(url = '/visualize?view=strata') {
  return renderHook(
    () => ({ timeline: useTimelineCutoff(YEARS), search: useLocation().search }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
      ),
    }
  );
}

describe('useTimelineCutoff', () => {
  it('没有 ?t= 或值不在数据里 → 停在最新', () => {
    expect(setup().result.current.timeline.cutoff).toBe(2020);
    expect(setup('/visualize?t=1999').result.current.timeline.cutoff).toBe(2020);
    expect(setup('/visualize?t=2015').result.current.timeline.cutoff).toBe(2015);
  });

  it('拖动途中不写 URL，松手才写，其他参数保留；回到最新时去掉 t', () => {
    const { result } = setup();
    act(() => result.current.timeline.preview(2010));
    expect(result.current.timeline.cutoff).toBe(2010);
    expect(result.current.search).toBe('?view=strata');
    act(() => result.current.timeline.commit(2015));
    expect(result.current.timeline.cutoff).toBe(2015);
    expect(result.current.search).toBe('?view=strata&t=2015');
    act(() => result.current.timeline.commit(2020));
    expect(result.current.search).toBe('?view=strata');
  });

  it('触摸变成滚页面 → 回到拖之前的位置', () => {
    const { result } = setup('/visualize?t=2015');
    act(() => result.current.timeline.preview(2010));
    act(() => result.current.timeline.cancel());
    expect(result.current.timeline.cutoff).toBe(2015);
  });

  it('从较早的年份播放：播完停在最新，不跳回起点', () => {
    const { result } = setup('/visualize?t=2010');
    act(() => result.current.timeline.togglePlay());
    expect(result.current.timeline.playing).toBe(true);
    act(() => result.current.timeline.advance(2015));
    act(() => result.current.timeline.advance(2020));
    act(() => result.current.timeline.completePlay());
    expect(result.current.timeline).toMatchObject({ playing: false, cutoff: 2020 });
    expect(result.current.search).toBe('');
  });

  it('播放中途停下 / 用手拖 → 停在那里', () => {
    const { result } = setup('/visualize?t=2010');
    act(() => result.current.timeline.togglePlay());
    act(() => result.current.timeline.advance(2015));
    act(() => result.current.timeline.togglePlay());
    expect(result.current.timeline).toMatchObject({ playing: false, cutoff: 2015 });
    act(() => result.current.timeline.togglePlay());
    act(() => result.current.timeline.preview(2010));
    expect(result.current.timeline.playing).toBe(false);
  });
});
