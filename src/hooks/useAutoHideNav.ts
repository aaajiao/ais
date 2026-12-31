import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/** 往下滑多远才收起：读内容时手指的小抖动不算 */
const HIDE_AFTER_PX = 24;
/** 往上滑多远就放回来：要比收起更灵敏，用户往上滑多半就是在找导航 */
const SHOW_AFTER_PX = 12;
/** 离顶部这么近时一直显示 */
const TOP_ZONE_PX = 48;
/** 到底了就放回来：`<main>` 的底部 padding 本来就是留给导航的，不会盖住内容 */
const END_ZONE_PX = 4;
/** 剩下的内容不到这么多就不收，否则刚收起又到底弹回来 */
const MIN_REST_PX = 120;
/** 手指离开后，隔这么久没有新的滚动事件，惯性才算结束 */
const IDLE_MS = 200;

/**
 * 手机上往下滑时收起底部导航，往上轻滑、滑到底或换页时放回来。
 *
 * 状态写在 `shell` 的 `data-nav="hidden"` 上，不进 React state：每次收放不该让整页
 * 重新渲染。样式用 Tailwind 变体 `nav-hidden:`（`src/index.css`，只在 < 1024px 生效）。
 *
 * 只认手指和滚轮带来的滚动。返回时恢复位置、选中后把元素滚出来、内容变高这些
 * 程序滚动不算，否则导航会自己跳走。
 */
export function useAutoHideNav(
  mainRef: RefObject<HTMLElement | null>,
  shellRef: RefObject<HTMLElement | null>
) {
  const { key, pathname } = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    const main = mainRef.current;
    const shell = shellRef.current;
    if (!main || !shell) return;

    let byUser = false;
    let last = 0;
    /** 同一方向上累计滑了多远；换方向就从头算 */
    let travel = 0;
    let idle: ReturnType<typeof setTimeout> | undefined;

    const show = () => {
      travel = 0;
      delete shell.dataset.nav;
    };
    const keepAlive = () => {
      clearTimeout(idle);
      idle = setTimeout(() => {
        byUser = false;
      }, IDLE_MS);
    };
    const onInput = () => {
      if (!byUser) {
        byUser = true;
        last = main.scrollTop;
        travel = 0;
      }
      keepAlive();
    };
    const onScroll = () => {
      if (!byUser) return;
      keepAlive();
      const top = main.scrollTop;
      const rest = main.scrollHeight - main.clientHeight - top;
      const delta = top - last;
      last = top;
      if (top <= TOP_ZONE_PX || rest <= END_ZONE_PX) return show();
      travel = Math.sign(delta) === Math.sign(travel) ? travel + delta : delta;
      if (travel <= -SHOW_AFTER_PX) show();
      else if (travel >= HIDE_AFTER_PX && rest >= MIN_REST_PX) {
        shell.dataset.nav = 'hidden';
      }
    };
    // 收起的只是样子，键盘和读屏仍然走得到；焦点一进去就放回来
    const onFocus = (e: FocusEvent) => {
      if ((e.target as Element).closest('[data-nav-bar]')) show();
    };

    main.addEventListener('touchmove', onInput, { passive: true });
    main.addEventListener('wheel', onInput, { passive: true });
    main.addEventListener('scroll', onScroll, { passive: true });
    shell.addEventListener('focusin', onFocus);
    window.addEventListener('resize', show); // 转屏、开合
    return () => {
      clearTimeout(idle);
      main.removeEventListener('touchmove', onInput);
      main.removeEventListener('wheel', onInput);
      main.removeEventListener('scroll', onScroll);
      shell.removeEventListener('focusin', onFocus);
      window.removeEventListener('resize', show);
    };
  }, [mainRef, shellRef]);

  // 换页放回来；只改查询参数的 REPLACE（时间轴松手、选中作品）还在原地，不动
  const previous = useRef({ key, pathname });
  useLayoutEffect(() => {
    const { key: previousKey, pathname: previousPath } = previous.current;
    previous.current = { key, pathname };
    if (previousKey === key) return;
    if (navigationType === 'REPLACE' && previousPath === pathname) return;
    if (shellRef.current) delete shellRef.current.dataset.nav;
  }, [key, pathname, navigationType, shellRef]);
}
