import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/** 内容还没长到够高时，最多等多久 */
const RESTORE_TIMEOUT_MS = 4000;
/**
 * 恢复到位之后再守多久。页面常常先按兜底尺寸画一遍，量到真实宽度后再重排；
 * 内容变高时 Chrome 的滚动锚定会把位置带走，要重新放回去。
 */
const SETTLE_MS = 500;
/** 切换吸顶选项卡时放进 navigate 的 state */
export const BELOW_APP_BAR = { belowAppBar: true };
const USER_INPUT_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/**
 * `<main>` 的滚动位置管理。
 *
 * 滚动容器是 `<main>` 而不是 window，浏览器自带的滚动恢复管不到；App 用
 * BrowserRouter，react-router 的 `<ScrollRestoration>` 也用不了。规则跟浏览器一致：
 *
 * - PUSH（点进新页面 / 切视图）、REPLACE 到另一个页面 → 回到顶部。带着
 *   `BELOW_APP_BAR` 的例外：停在应用顶栏下面，吸顶的选项卡才不会从手指下面掉下去
 * - POP（返回 / 前进）→ 恢复离开时的位置；内容异步长出来时等它够高再恢复
 * - REPLACE 但还在同一页（只改查询参数）→ 不动
 *
 * 用户一旦开始滚动 / 触摸，立即放弃恢复，不跟手抢。
 */
export function useMainScrollRestoration(ref: RefObject<HTMLElement | null>) {
  const { key, pathname, state } = useLocation();
  const belowAppBar = (state as typeof BELOW_APP_BAR | null)?.belowAppBar === true;
  const navigationType = useNavigationType();
  const positions = useRef(new Map<string, number>());
  const activeKey = useRef(key);
  const activePath = useRef(pathname);
  const restoring = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => {
      // 恢复途中的 scroll 来自内容重排（夹取 / 锚定），不能覆盖目标位置
      if (!restoring.current) positions.current.set(activeKey.current, el.scrollTop);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [ref]);

  useLayoutEffect(() => {
    const el = ref.current;
    const previousKey = activeKey.current;
    if (!el || previousKey === key) return;
    const samePage = activePath.current === pathname;
    activeKey.current = key;
    activePath.current = pathname;
    const saved = positions.current;

    if (navigationType === 'REPLACE' && samePage) {
      const carried = saved.get(previousKey);
      if (carried !== undefined) saved.set(key, carried);
      return;
    }

    if (navigationType !== 'POP') {
      // 手机上顶栏在 <main> 里；电脑上它是 display: none，高度为 0
      const appBar = belowAppBar ? el.querySelector<HTMLElement>('[data-app-bar]') : null;
      // iPhone Duo 展开全屏时选项卡不贴顶，停在时间块下沿：少滚这一截，否则内容开头被它盖住
      const stickyTop = appBar ? parseFloat(getComputedStyle(appBar).scrollMarginBottom) || 0 : 0;
      el.scrollTop = Math.min(el.scrollTop, (appBar?.offsetHeight ?? 0) - stickyTop);
      saved.set(key, el.scrollTop);
      return;
    }

    const target = saved.get(key) ?? 0;
    const apply = () => {
      el.scrollTop = target;
      return Math.abs(el.scrollTop - target) <= 1;
    };
    restoring.current = true;
    let observer: ResizeObserver | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      restoring.current = false;
      observer?.disconnect();
      clearTimeout(timer);
      for (const type of USER_INPUT_EVENTS) el.removeEventListener(type, stop);
    };
    let settled = false;
    const restore = () => {
      if (!apply() || settled) return;
      settled = true;
      clearTimeout(timer);
      timer = setTimeout(stop, SETTLE_MS);
    };
    timer = setTimeout(stop, RESTORE_TIMEOUT_MS);
    restore();
    if (typeof ResizeObserver !== 'undefined' && el.firstElementChild) {
      observer = new ResizeObserver(restore);
      observer.observe(el.firstElementChild);
    }
    for (const type of USER_INPUT_EVENTS) {
      el.addEventListener(type, stop, { passive: true });
    }
    return stop;
  }, [key, pathname, navigationType, belowAppBar, ref]);
}
