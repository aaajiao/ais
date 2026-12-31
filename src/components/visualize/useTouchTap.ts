import { useCallback, useMemo, useRef } from 'react';

/**
 * 区分「手指点」和「鼠标点」。
 *
 * 四个视图里的元素在手机上只有几个像素，手指点下去之前也看不到 hover 提示，所以手机
 * 布局里手指第一下只选中并显示信息，再点才打开；鼠标能精确指到、也有 hover，仍然一次
 * 点击就打开。≥1024px（iPad 横屏、触屏笔记本）没有贴底的信息条，手指也是一次打开，
 * 否则选中的内容显示在屏幕外面，看起来像没反应。
 *
 * 按每次实际用的输入设备判断，不用 `(pointer: coarse)`：同一台 iPad / 触屏笔记本
 * 两种都会用。键盘触发的 click 之前没有 pointerdown，按鼠标处理。
 *
 * 用法：把 `pointerProps` 挂在画布上；画布里各元素的 onClick 先
 * `if (isTouchTap()) return;` 让事件冒泡，由画布的 onClick 统一找最近的元素。
 * 移入时先看 `isTouch()`：手指点完浏览器会补发 mouseenter，那不是 hover。移出一律清掉。
 */
export function useTouchTap(isCompact: boolean) {
  const last = useRef({ type: 'mouse', x: 0, y: 0 });
  const onPointerDownCapture = useCallback((e: React.PointerEvent) => {
    last.current = { type: e.pointerType, x: e.clientX, y: e.clientY };
  }, []);
  // 手指点过之后鼠标又动了：马上认回鼠标，不用等它按下
  const onPointerMoveCapture = useCallback((e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') last.current.type = 'mouse';
  }, []);
  const onKeyDownCapture = useCallback(() => {
    last.current.type = 'mouse';
  }, []);
  const isTouch = useCallback(() => last.current.type === 'touch', []);
  const isTouchTap = useCallback(
    () => isCompact && last.current.type === 'touch',
    [isCompact]
  );
  /**
   * 手指在元素里的位置。不能用 click 事件自己的坐标：浏览器会把手指的 click 挪到它猜的
   * 可点元素上（Chrome 的 touch adjustment），元素挤在一起时会挪错。
   */
  const tapPoint = useCallback((surface: Element) => {
    const rect = surface.getBoundingClientRect();
    return { x: last.current.x - rect.left, y: last.current.y - rect.top };
  }, []);
  const pointerProps = useMemo(
    () => ({
      onPointerDownCapture,
      onPointerMoveCapture,
      onPointerOverCapture: onPointerMoveCapture,
      onKeyDownCapture,
    }),
    [onPointerDownCapture, onPointerMoveCapture, onKeyDownCapture]
  );
  return { pointerProps, isTouch, isTouchTap, tapPoint };
}

/**
 * 手指选中之后，等这么久画面才能动、信息条才接触摸。比双击的间隔（300ms）长一点：
 * 在这之前第二下还可能落下来，它必须落在图上原来的位置。
 */
export const DOUBLE_TAP_SETTLE_MS = 350;

/** 手指点击允许偏离元素边缘多远（CSS px）—— 44px 触控目标的一半 */
export const TAP_SLOP = 22;

/**
 * 离点击位置最近的元素。`r` 是元素自身半径，距离从边缘算起；都超出 TAP_SLOP 返回 []。
 * 结果按距离升序，叠在一起的元素因此可以轮流选。
 */
export function nearestTargets<T extends { x: number; y: number; r?: number }>(
  targets: readonly T[],
  x: number,
  y: number,
  slop: number = TAP_SLOP
): T[] {
  return targets
    .map((target) => ({
      target,
      center: Math.hypot(target.x - x, target.y - y),
      edge: Math.max(0, Math.hypot(target.x - x, target.y - y) - (target.r ?? 0)),
    }))
    .filter((c) => c.edge <= slop)
    .sort((a, b) => a.edge - b.edge || a.center - b.center)
    .map((c) => c.target);
}
