import { QueryClient, onlineManager } from '@tanstack/react-query';

// TanStack 默认假定启动时在线，只听 online / offline 事件。离线启动时它不知道自己
// 离线，之后的 online 事件就"没有变化"，查询不会重取，失败提示一直挂着。
if (typeof navigator !== 'undefined' && navigator.onLine === false) {
  onlineManager.setOnline(false);
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 分钟内数据视为新鲜
      gcTime: 1000 * 60 * 60 * 24, // 24 小时后垃圾回收（匹配持久化 maxAge）
      retry: 1, // 失败重试 1 次
      refetchOnWindowFocus: false, // 窗口聚焦不自动刷新
      networkMode: 'offlineFirst', // 离线优先模式
    },
  },
});
