import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTimelineScrubber } from './useTimelineScrubber';

describe('useTimelineScrubber', () => {
  it('enabled=false when values.length <= 1（单点不渲染契约）', () => {
    const { result: r0 } = renderHook(() =>
      useTimelineScrubber<number>({
        values: [],
        current: 0,
        onChange: () => {},
        playing: false,
      })
    );
    expect(r0.current.enabled).toBe(false);

    const { result: r1 } = renderHook(() =>
      useTimelineScrubber<number>({
        values: [2024],
        current: 2024,
        onChange: () => {},
        playing: false,
      })
    );
    expect(r1.current.enabled).toBe(false);
  });

  it('enabled=true when values.length > 1', () => {
    const { result } = renderHook(() =>
      useTimelineScrubber<number>({
        values: [2020, 2022, 2024],
        current: 2022,
        onChange: () => {},
        playing: false,
      })
    );
    expect(result.current.enabled).toBe(true);
  });

  it('currentIdx 反映 current 在 values 中的位置', () => {
    const { result } = renderHook(() =>
      useTimelineScrubber<number>({
        values: [2020, 2022, 2024, 2026],
        current: 2024,
        onChange: () => {},
        playing: false,
      })
    );
    expect(result.current.currentIdx).toBe(2);
  });

  it('current 不在 values 中 → currentIdx=0（防御）', () => {
    const { result } = renderHook(() =>
      useTimelineScrubber<number>({
        values: [2020, 2022, 2024],
        current: 9999,
        onChange: () => {},
        playing: false,
      })
    );
    expect(result.current.currentIdx).toBe(0);
  });

  it('playing=true + values.length<=1 → 立即 onPlayComplete（短路）', () => {
    const onPlayComplete = vi.fn();
    renderHook(() =>
      useTimelineScrubber<number>({
        values: [2024],
        current: 2024,
        onChange: () => {},
        playing: true,
        onPlayComplete,
      })
    );
    expect(onPlayComplete).toHaveBeenCalled();
  });

  it('播放途中回调和数据都用最新的，不用开播那一刻的', () => {
    vi.useFakeTimers({ toFake: ['performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    const old = vi.fn();
    const fresh = vi.fn();
    const done = vi.fn();
    const { rerender } = renderHook(
      ({ values, onChange }) =>
        useTimelineScrubber<string>({
          values,
          current: '2020-03-15',
          onChange,
          durationMs: 1000,
          playing: true,
          onPlayComplete: done,
        }),
      { initialProps: { values: ['2020-03-15', '2022-06-01', '2024-01-01'], onChange: old } }
    );
    act(() => vi.advanceTimersByTime(600));
    expect(old.mock.calls).toEqual([['2022-06-01']]);
    // 途中 URL 变了（新的 onChange），又多了一笔
    rerender({
      values: ['2020-03-15', '2022-06-01', '2024-01-01', '2025-02-02'],
      onChange: fresh,
    });
    act(() => vi.advanceTimersByTime(600));
    expect(old).toHaveBeenCalledTimes(1);
    expect(fresh).toHaveBeenLastCalledWith('2025-02-02');
    expect(done).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
