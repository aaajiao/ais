import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * 时间播头的状态：现在停在哪、是不是在播放。Strata（年份）和 Markets（成交日）共用。
 *
 * 拖动和播放途中只改内存里的 `live`，松手 / 停下才写 URL `?t=`：
 * WebKit 限制 `history.replaceState` 的频率（超过就抛 SecurityError），而且每写一次
 * URL 整页都要重新渲染，拖起来会顿。
 */
export function useTimelineCutoff<T extends string | number>(values: readonly T[]) {
  const [searchParams, setSearchParams] = useSearchParams();
  const last = values.length > 0 ? values[values.length - 1] : null;
  const raw = searchParams.get('t');
  // 没有 ?t= 或值不在数据里：停在最新
  const saved = values.find((v) => String(v) === raw) ?? last;

  const [live, setLive] = useState<T | null>(null);
  const [mode, setMode] = useState<'idle' | 'scrubbing' | 'playing'>('idle');
  // 松手后 URL 要晚一拍才更新，等它追上再放掉 live，否则播头会闪回旧位置
  if (mode === 'idle' && live !== null && live === saved) setLive(null);

  /** 播放推进一步 */
  const advance = useCallback((value: T) => setLive(value), []);
  /** 手在拖。正在播放的话就停下，跟着手走 */
  const preview = useCallback((value: T) => {
    setLive(value);
    setMode('scrubbing');
  }, []);

  const commit = useCallback(
    (value: T) => {
      setMode('idle');
      setLive(value);
      if (value === saved) return;
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value === last) next.delete('t');
          else next.set('t', String(value));
          return next;
        },
        { replace: true }
      );
    },
    [saved, last, setSearchParams]
  );

  /** 浏览器把这次触摸拿去滚页面了：回到拖之前的位置 */
  const cancel = useCallback(() => {
    setMode('idle');
    setLive(null);
  }, []);

  const cutoff = live ?? saved;
  const togglePlay = useCallback(() => {
    if (mode === 'playing') {
      if (cutoff !== null) commit(cutoff);
    } else {
      setLive(cutoff);
      setMode('playing');
    }
  }, [mode, cutoff, commit]);

  const completePlay = useCallback(() => {
    if (last !== null) commit(last);
  }, [last, commit]);

  return {
    cutoff,
    playing: mode === 'playing',
    advance,
    preview,
    commit,
    cancel,
    togglePlay,
    completePlay,
  };
}
