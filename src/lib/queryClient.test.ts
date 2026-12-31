import { afterEach, describe, expect, it, vi } from 'vitest';
import { onlineManager } from '@tanstack/react-query';
import { queryClient } from './queryClient';

describe('queryClient：断网', () => {
  afterEach(() => {
    onlineManager.setOnline(true);
    queryClient.clear();
    vi.useRealTimers();
  });

  it('断网时查询直接报错，不停在"既没报错也没数据"（页面会显示成没有作品）', async () => {
    onlineManager.setOnline(false);
    const queryFn = vi.fn().mockRejectedValue(new Error('offline'));
    await expect(queryClient.fetchQuery({ queryKey: ['x'], queryFn, ...queryRetry() })).rejects.toThrow('offline');
    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryState(['x'])).toMatchObject({ status: 'error', fetchStatus: 'idle' });
  });

  it('有网时失败重试一次', async () => {
    vi.useFakeTimers();
    const queryFn = vi.fn().mockRejectedValue(new Error('500'));
    const result = expect(
      queryClient.fetchQuery({ queryKey: ['y'], queryFn, ...queryRetry() })
    ).rejects.toThrow('500');
    await vi.advanceTimersByTimeAsync(5000);
    await result;
    expect(queryFn).toHaveBeenCalledTimes(2);
  });

  it('断网时保存立刻失败，不停在"保存中"', async () => {
    onlineManager.setOnline(false);
    const mutationFn = vi.fn().mockRejectedValue(new Error('offline'));
    const mutation = queryClient.getMutationCache().build(queryClient, { mutationFn });
    await expect(mutation.execute(undefined)).rejects.toThrow('offline');
    expect(mutation.state).toMatchObject({ status: 'error', isPaused: false });
  });
});

/** fetchQuery 默认不重试，这里要测的是页面里 useQuery 用的默认值 */
function queryRetry() {
  return { retry: queryClient.getDefaultOptions().queries!.retry };
}
