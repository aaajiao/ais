import { useEffect, useRef } from 'react';

/**
 * useTimelineScrubber — generic scrubber controller for visualize ribbons.
 *
 * 单一职责：把"播放/暂停/index 推进"封装成一个跟视图无关的 hook，
 * 不接 URL / view state（这些留在 view 自己）。
 *
 * Strata / Markets 各自的 ribbon 调它，rAF 播放期间会持续调 onChange(values[idx])
 * 推动 cutoff 改变。播完最后一帧 / unmount 自动清 RAF。
 *
 * `enabled = values.length > 1` —— 单点数据 ribbon 不渲染（沿用 v1.5 Timeline 行为）。
 */

export interface UseTimelineScrubberOptions<T> {
  values: T[];
  current: T;
  onChange: (next: T) => void;
  /** play 时把整段 values 走完所用毫秒数；默认 6000ms */
  durationMs?: number;
  /** 外部 toggle play 信号，由 view 控制（让 view 决定 URL pollution 时机） */
  playing: boolean;
  /** 播到最后一个值时回调一次。view 用来翻 playing=false 并把终点写进 URL */
  onPlayComplete?: () => void;
}

export interface UseTimelineScrubberResult {
  /** value 在 values 中的 index；当前不在 values 时为 0 */
  currentIdx: number;
  /** values.length > 1 才"启用" —— 单点时 ribbon 不渲染 */
  enabled: boolean;
}

const DEFAULT_DURATION_MS = 6000;

export function useTimelineScrubber<T>(
  opts: UseTimelineScrubberOptions<T>
): UseTimelineScrubberResult {
  const {
    values,
    current,
    onChange,
    durationMs = DEFAULT_DURATION_MS,
    playing,
    onPlayComplete,
  } = opts;

  const len = values.length;
  const currentIdx = Math.max(0, values.indexOf(current));

  const rafRef = useRef<number | null>(null);
  const startTsRef = useRef<number | null>(null);
  const startIdxRef = useRef<number>(0);

  // 播放要几秒，途中 URL 会变、数据会刷新。每一帧都读最新的，不能用开播那一刻的：
  // 旧回调会把途中清掉的选中项写回 URL
  const latest = useRef({ values, onChange, onPlayComplete });
  useEffect(() => {
    latest.current = { values, onChange, onPlayComplete };
  });

  useEffect(() => {
    if (!playing) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      startTsRef.current = null;
      return;
    }
    if (len <= 1) {
      onPlayComplete?.();
      return;
    }

    startTsRef.current = null;
    startIdxRef.current = currentIdx >= len - 1 ? 0 : currentIdx;
    // 这个 effect 只在 playing 翻转时跑，闭包里的 current 是开播那一刻的，要自己记进度
    let shown = current;

    const tick = (ts: number) => {
      if (startTsRef.current === null) startTsRef.current = ts;
      const elapsed = ts - startTsRef.current;
      const progress = Math.min(1, elapsed / durationMs);
      const now = latest.current;
      const lastIdx = now.values.length - 1;
      const fromIdx = startIdxRef.current;
      const span = lastIdx - fromIdx;
      const next =
        now.values[
          span <= 0 ? lastIdx : Math.min(lastIdx, fromIdx + Math.floor(progress * span))
        ];
      if (next !== undefined && next !== shown) {
        shown = next;
        now.onChange(next);
      }
      if (progress >= 1) {
        now.onPlayComplete?.();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    // 仅当 playing 翻转时启动/停止；rAF 内部读 latest 拿最新值，
    // 把 values/current/onChange 加进依赖会让 play 每帧重启。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  return {
    currentIdx,
    enabled: len > 1,
  };
}
