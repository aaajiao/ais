import { useMemo, useEffect, useLayoutEffect, useCallback, useRef, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useVirtualizer, type VirtualItem } from '@tanstack/react-virtual';
import { useHistoryRecord } from '@/hooks/useHistoryState';
import { useIsCompact } from '@/hooks/useMediaQuery';
import type { PageResult } from '@/lib/paginationUtils';

export interface FlattenedItem<T> {
  type: 'header' | 'item';
  key: string;
  data: T | GroupHeaderData;
}

export interface GroupHeaderData {
  groupKey: string;
  label: string;
  count: number;
}

export interface UseInfiniteVirtualListOptions<T> {
  queryKey: readonly unknown[];
  queryFn: (params: { pageParam: string | null }) => Promise<PageResult<T>>;
  getItemId: (item: T) => string;
  enabled?: boolean;
  groupBy?: (item: T) => string;
  groupLabelFn?: (key: string) => string;
  estimateSize?: (item: FlattenedItem<T>) => number;
  overscan?: number;
}

export interface UseInfiniteVirtualListReturn<T> {
  // Data
  items: T[];
  flattenedItems: FlattenedItem<T>[];
  totalLoaded: number;

  // State
  isLoading: boolean;
  isFetchingNextPage: boolean;
  error: Error | null;
  hasNextPage: boolean;

  // Virtualizer
  virtualizer: ReturnType<typeof useVirtualizer<HTMLElement, Element>>;
  /** 挂在列表容器上 */
  listRef: (node: HTMLDivElement | null) => void;
  /** 行的 `start` 从滚动容器顶部算起，定位到列表里要减掉它 */
  rowOffset: number;

  // Actions
  fetchNextPage: () => void;
  refetch: () => void;
}

/**
 * 无限加载的虚拟列表。
 *
 * 滚动容器分两种：电脑上是列表自己（标题、筛选、搜索固定在上面）；手机上是 `<main>`，
 * 标题、筛选、搜索跟着一起滚走，否则列表只剩屏幕的三分之一。
 */
export function useInfiniteVirtualList<T>({
  queryKey,
  queryFn,
  getItemId,
  enabled = true,
  groupBy,
  groupLabelFn,
  estimateSize = () => 96,
  overscan = 5,
}: UseInfiniteVirtualListOptions<T>): UseInfiniteVirtualListReturn<T> {
  const [list, listRef] = useState<HTMLDivElement | null>(null);
  const isCompact = useIsCompact();
  const scroller = isCompact ? (list?.closest<HTMLElement>('main') ?? null) : list;

  // Use React Query's useInfiniteQuery
  const {
    data,
    fetchNextPage,
    hasNextPage = false,
    isFetchingNextPage,
    isLoading,
    error,
    refetch,
  } = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => queryFn({ pageParam }),
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    initialPageParam: null as string | null,
    enabled,
  });

  // Flatten all pages into a single array
  const items = useMemo(() => {
    if (!data?.pages) return [];
    return data.pages.flatMap((page) => page.data);
  }, [data?.pages]);

  // Create flattened items with optional grouping
  const flattenedItems = useMemo<FlattenedItem<T>[]>(() => {
    if (!groupBy) {
      return items.map((item) => ({
        type: 'item' as const,
        key: getItemId(item),
        data: item,
      }));
    }

    // Group items while preserving order
    const groups = new Map<string, T[]>();
    const groupOrder: string[] = [];

    items.forEach((item) => {
      const key = groupBy(item);
      if (!groups.has(key)) {
        groups.set(key, []);
        groupOrder.push(key);
      }
      groups.get(key)!.push(item);
    });

    const result: FlattenedItem<T>[] = [];
    groupOrder.forEach((groupKey) => {
      const groupItems = groups.get(groupKey)!;
      result.push({
        type: 'header',
        key: `header-${groupKey}`,
        data: {
          groupKey,
          label: groupLabelFn?.(groupKey) ?? groupKey,
          count: groupItems.length,
        },
      });
      groupItems.forEach((item) => {
        result.push({
          type: 'item',
          key: getItemId(item),
          data: item,
        });
      });
    });

    return result;
  }, [items, groupBy, groupLabelFn, getItemId]);

  // 列表顶部离 <main> 内容顶部多远。上面的筛选换行、提示条出现时会变
  const [rowOffset, setRowOffset] = useState(0);
  useLayoutEffect(() => {
    if (!list || !scroller) return;
    const measure = () =>
      setRowOffset(
        list === scroller
          ? 0
          : Math.round(
              list.getBoundingClientRect().top -
                scroller.getBoundingClientRect().top +
                scroller.scrollTop
            )
      );
    measure();
    if (list === scroller || !list.parentElement || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(list.parentElement);
    return () => observer.disconnect();
  }, [list, scroller]);

  // 量过的行高跟着历史记录走：返回时总高度一开始就对，滚动位置才能落回原来那一行
  const { initial: savedSizes, save: saveSizes } = useHistoryRecord<VirtualItem[]>('list-sizes');

  // Setup virtualizer
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual returns non-memoizable functions; React Compiler skip is intentional.
  const virtualizer = useVirtualizer({
    count: flattenedItems.length + (hasNextPage ? 1 : 0), // +1 for loading indicator
    getScrollElement: () => scroller,
    scrollMargin: rowOffset,
    getItemKey: (index) => flattenedItems[index]?.key ?? 'loading-indicator',
    initialMeasurementsCache: savedSizes,
    estimateSize: (index) => {
      if (index >= flattenedItems.length) return 48; // Loading indicator height
      return estimateSize(flattenedItems[index]);
    },
    overscan,
  });
  useEffect(
    () => () => saveSizes(virtualizer.takeSnapshot()),
    [saveSizes, virtualizer]
  );

  // 跨过 1024px（iPad 转屏、拉窄窗口）时滚动容器会换，把最上面那一行带过去
  const topRow = useRef<string | null>(null);
  const previousScroller = useRef(scroller);
  useEffect(() => {
    const switched = previousScroller.current && scroller && previousScroller.current !== scroller;
    previousScroller.current = scroller;
    if (!switched) return;
    const index = flattenedItems.findIndex((item) => item.key === topRow.current);
    // 等 rowOffset 量好
    const frame = requestAnimationFrame(() => {
      if (index >= 0) return virtualizer.scrollToIndex(index, { align: 'start' });
      // 还在顶部：新容器可能留着上一次转屏时的位置，要清掉。WebKit 关掉再打开 overflow 后
      // 画面停在旧位置，内部却当自己在 0，直接滚到 0 没有反应，先挪 1px
      scroller.scrollTo(0, 1);
      scroller.scrollTo(0, 0);
    });
    return () => cancelAnimationFrame(frame);
    // 只在换容器时跑；列表内容变化不该动滚动位置
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scroller]);

  // Infinite scroll detection
  const handleScroll = useCallback(() => {
    const virtualItems = virtualizer.getVirtualItems();
    const lastItem = virtualItems[virtualItems.length - 1];
    const top = scroller?.scrollTop ?? 0;
    const first = top > rowOffset ? virtualItems.find((item) => item.end > top) : undefined;
    topRow.current = first ? String(first.key) : null;

    if (
      lastItem &&
      lastItem.index >= flattenedItems.length - overscan &&
      hasNextPage &&
      !isFetchingNextPage
    ) {
      fetchNextPage();
    }
  }, [
    scroller,
    rowOffset,
    virtualizer,
    flattenedItems.length,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    overscan,
  ]);

  // Attach scroll listener
  useEffect(() => {
    if (!scroller) return;

    scroller.addEventListener('scroll', handleScroll);
    return () => scroller.removeEventListener('scroll', handleScroll);
  }, [handleScroll, scroller]);

  // Also check on virtual items change
  const virtualItems = virtualizer.getVirtualItems();
  useEffect(() => {
    handleScroll();
  }, [virtualItems, handleScroll]);

  // 换了筛选（点 chip、改搜索词、返回）就从头看。手机上不动：`<main>` 归
  // useMainScrollRestoration 管
  const queryId = JSON.stringify(queryKey);
  const shownQuery = useRef(queryId);
  useEffect(() => {
    if (shownQuery.current === queryId) return;
    shownQuery.current = queryId;
    if (!isCompact) list?.scrollTo(0, 0);
  }, [queryId, isCompact, list]);

  return {
    items,
    flattenedItems,
    totalLoaded: items.length,
    isLoading,
    isFetchingNextPage,
    error: error as Error | null,
    hasNextPage,
    virtualizer,
    listRef,
    rowOffset,
    fetchNextPage,
    refetch,
  };
}

// Type guard for group header
export function isGroupHeader<T>(
  item: FlattenedItem<T>
): item is FlattenedItem<T> & { data: GroupHeaderData } {
  return item.type === 'header';
}
