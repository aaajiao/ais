import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/**
 * 跟着「历史记录里的这一条」走的 view 状态：点进详情再返回时还在，刷新 / 重新
 * 点进来就是初始值。
 *
 * 为什么不放 URL：分组方式、缩放位置、钉住的节点属于"我正看到哪里"，不是可分享
 * 的地址；为什么不放组件 state：离开页面组件就卸载了。按 `location.key` 存模块级
 * Map，和 `useMainScrollRestoration` 用同一把钥匙，两者一起恢复。
 */
const store = new Map<string, unknown>();
const MAX_ENTRIES = 400;

function write(id: string, value: unknown) {
  store.delete(id);
  store.set(id, value);
  if (store.size > MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest !== undefined) store.delete(oldest);
  }
}

export function useHistoryState<T>(
  name: string,
  initial: T
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const { key } = useLocation();
  const id = `${key}:${name}`;
  const [value, setValue] = useState<T>(() =>
    store.has(id) ? (store.get(id) as T) : initial
  );
  // 返回 / 前进到同一个页面的另一条记录：组件没卸载，要换成那一条自己的值
  const navigationType = useNavigationType();
  const [shownId, setShownId] = useState(id);
  if (shownId !== id) {
    setShownId(id);
    if (navigationType === 'POP' && store.has(id)) setValue(store.get(id) as T);
  }
  // replace 导航（拖时间轴写 ?t=）会换 key 但不卸载组件，这里顺带搬到新 key 下
  useEffect(() => {
    write(id, value);
  }, [id, value]);
  return [value, setValue];
}

/**
 * 同上，但写入不触发渲染 —— 给每帧都在变的值（地图镜头）用。
 */
export function useHistoryRecord<T>(name: string): {
  initial: T | undefined;
  save: (value: T) => void;
} {
  const { key } = useLocation();
  const id = `${key}:${name}`;
  const [initial] = useState<T | undefined>(() => store.get(id) as T | undefined);
  const last = useRef<T | undefined>(initial);
  // 同 useHistoryState：replace 导航换了 key，把值搬过去
  useEffect(() => {
    if (last.current !== undefined) write(id, last.current);
  }, [id]);
  const save = useCallback(
    (value: T) => {
      last.current = value;
      write(id, value);
    },
    [id]
  );
  return { initial, save };
}

/** 测试隔离用：MemoryRouter 的首条记录 key 永远是 'default' */
export function clearHistoryState() {
  store.clear();
}
