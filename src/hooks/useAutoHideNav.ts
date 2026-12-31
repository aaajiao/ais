import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/** 往下滑多远才收起：读内容时手指的小抖动不算 */
const HIDE_AFTER_PX = 24;
/** 往上滑多远就放回来：要比收起更灵敏，用户往上滑多半就是在找导航 */
const SHOW_AFTER_PX = 12;
/** 离顶部这么近时一直显示 */
const TOP_ZONE_PX = 48;
/** 剩下的内容不到这么多就不收。要大于导航的高度（最高 99px），否则刚收起又到底弹回来 */
const MIN_REST_PX = 120;
/** 手指离开后，隔这么久没有新的滚动事件，惯性才算结束 */
const IDLE_MS = 200;

/**
 * 手机上往下滑时收起底部导航，往上轻滑、滑到底或换页时放回来。
 *
 * 状态写在 `shell` 的 `data-nav="hidden"` 上，不进 React state：每次收放不该让整页
 * 重新渲染。样式用 Tailwind 变体 `nav-hidden:`（`src/index.css`，只在 < 1024px 生效）。
 *
 * 只有手指和滚轮带来的滚动能让它收起。返回时恢复位置、选中后把元素滚出来、内容变高
 * 这些程序滚动不算，否则导航会自己跳走。放回来则不挑来源：筛选后列表变短、退出编辑后
 * 页面变短时，页面可能再也滚不动，这时还收着的话就没有导航可用了。
 */
export function useAutoHideNav(
  mainRef: RefObject<HTMLElement | null>,
  shellRef: RefObject<HTMLElement | null>
) {
  const { key, pathname } = useLocation();
  const navigationType = useNavigationType();
  /** 这一串滚动是不是手指或滚轮带来的 */
  const byUser = useRef(false);

  useEffect(() => {
    const main = mainRef.current;
    const shell = shellRef.current;
    if (!main || !shell) return;

    let last = 0;
    /** 同一方向上累计滑了多远；换方向就从头算 */
    let travel = 0;
    let idle: ReturnType<typeof setTimeout> | undefined;
    /** `<main>` 的底部 padding，留给导航的那一段。露出来时导航就该在那里 */
    let reserved = 0;
    const measure = () => {
      reserved = Number.parseFloat(getComputedStyle(main).paddingBottom) || 0;
    };
    measure();

    const rest = () => main.scrollHeight - main.clientHeight - main.scrollTop;
    const mustShow = () => main.scrollTop <= TOP_ZONE_PX || rest() <= reserved;
    const show = () => {
      travel = 0;
      delete shell.dataset.nav;
    };
    const keepAlive = () => {
      clearTimeout(idle);
      idle = setTimeout(() => {
        byUser.current = false;
      }, IDLE_MS);
    };
    const onInput = () => {
      if (!byUser.current) {
        byUser.current = true;
        last = main.scrollTop;
        travel = 0;
      }
      keepAlive();
    };
    const onScroll = () => {
      const top = main.scrollTop;
      const delta = top - last;
      last = top;
      if (byUser.current) keepAlive();
      if (mustShow()) return show();
      if (!byUser.current) return;
      travel = Math.sign(delta) === Math.sign(travel) ? travel + delta : delta;
      if (travel <= -SHOW_AFTER_PX) show();
      else if (travel >= HIDE_AFTER_PX && rest() >= MIN_REST_PX) {
        shell.dataset.nav = 'hidden';
      }
    };
    const onResize = () => {
      measure();
      show();
    };
    // 内容变短不一定带来滚动事件（位置没被夹住时就没有），单独看着
    const observer =
      typeof ResizeObserver === 'undefined' || !main.firstElementChild
        ? null
        : new ResizeObserver(() => {
            if (mustShow()) show();
          });
    if (main.firstElementChild) observer?.observe(main.firstElementChild);
    // 收起的只是样子，键盘和读屏仍然走得到；焦点一进去就放回来
    const onFocus = (e: FocusEvent) => {
      if ((e.target as Element).closest('[data-nav-bar]')) show();
    };

    main.addEventListener('touchmove', onInput, { passive: true });
    main.addEventListener('wheel', onInput, { passive: true });
    main.addEventListener('scroll', onScroll, { passive: true });
    shell.addEventListener('focusin', onFocus);
    window.addEventListener('resize', onResize); // 转屏、开合
    return () => {
      clearTimeout(idle);
      observer?.disconnect();
      main.removeEventListener('touchmove', onInput);
      main.removeEventListener('wheel', onInput);
      main.removeEventListener('scroll', onScroll);
      shell.removeEventListener('focusin', onFocus);
      window.removeEventListener('resize', onResize);
    };
  }, [mainRef, shellRef]);

  // 换页放回来；只改查询参数的 REPLACE（时间轴松手、选中作品）还在原地，不动
  const previous = useRef({ key, pathname });
  useLayoutEffect(() => {
    const { key: previousKey, pathname: previousPath } = previous.current;
    previous.current = { key, pathname };
    if (previousKey === key) return;
    if (navigationType === 'REPLACE' && previousPath === pathname) return;
    // 点返回时手指常常会动一点；接下来恢复位置的那次滚动不能算在它头上
    byUser.current = false;
    if (shellRef.current) delete shellRef.current.dataset.nav;
  }, [key, pathname, navigationType, shellRef]);
}
