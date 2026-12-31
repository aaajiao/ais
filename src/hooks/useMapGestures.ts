/**
 * 地图式缩放 / 平移（Diaspora 用）。
 *
 * 镜头用「可视区中心落在内容的百分之几」表示，不用像素：折叠屏开合、转屏时
 * 容器尺寸会变，看着的那一块不变。
 *
 * 手机和电脑分开处理，原则都是「没放大时不抢页面滚动」：
 *
 * | | 手机（touch） | 电脑（mouse / 触控板） |
 * |---|---|---|
 * | 放大缩小 | 双指捏合，围绕两指中点 | 触控板捏合，或 Ctrl / ⌘ + 滚轮，围绕光标 |
 * | 快速放大 | 双击放大到 2.5×，再双击回全图 | 双击放大一档，Shift + 双击缩小 |
 * | 平移 | 放大后单指拖，带惯性 | 放大后按住拖 |
 * | 页面滚动 | 全图时单指照常滚页面；放大后拖到边缘会接着滚页面 | 普通滚轮永远滚页面 |
 * | 键盘 | – | + / − / 0，放大后方向键平移 |
 *
 * 平移始终夹在内容范围内，不会把图拖出框。从节点上开始拖也能平移：移动超过几个
 * 像素才算拖，算拖之后会吃掉紧跟着的 click，不会误开节点。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface MapCamera {
  /** 1 = 全图 */
  zoom: number;
  /** 可视区中心在内容里的位置，0..1 */
  x: number;
  y: number;
}

export interface Viewport {
  width: number;
  height: number;
}

export const FULL_MAP: MapCamera = { zoom: 1, x: 0.5, y: 0.5 };

const ZOOM_EPSILON = 0.001;
const TOUCH_SLOP = 8;
const MOUSE_SLOP = 4;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_RADIUS = 30;
const DOUBLE_TAP_ZOOM = 2.5;
const ANIMATION_MS = 220;
/** 惯性衰减时间常数，接近 iOS 原生滚动的手感 */
const INERTIA_TAU_MS = 325;
const INERTIA_MIN_SPEED = 0.03;
/** 捏合时两根手指很少同时离开。先抬起一根后这么久之内，剩下那根的移动不算甩 */
const PINCH_RELEASE_MS = 150;
const KEY_PAN_RATIO = 0.15;

// ─── 纯函数：镜头运算 ──────────────────────────────────────────────────────

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** 夹住缩放倍数和平移范围：可视区永远在内容里面 */
export function clampCamera(camera: MapCamera, maxZoom: number): MapCamera {
  const zoom = clamp(camera.zoom, 1, maxZoom);
  const half = 0.5 / zoom;
  return {
    zoom,
    x: clamp(camera.x, half, 1 - half),
    y: clamp(camera.y, half, 1 - half),
  };
}

/** 缩放到 `zoom`，屏幕上 (px, py) 下面的内容保持不动 */
export function zoomCameraAt(
  camera: MapCamera,
  zoom: number,
  px: number,
  py: number,
  viewport: Viewport,
  maxZoom: number
): MapCamera {
  const next = clamp(zoom, 1, maxZoom);
  const dx = (px - viewport.width / 2) / viewport.width;
  const dy = (py - viewport.height / 2) / viewport.height;
  return clampCamera(
    {
      zoom: next,
      x: camera.x + dx / camera.zoom - dx / next,
      y: camera.y + dy / camera.zoom - dy / next,
    },
    maxZoom
  );
}

/** 内容跟着手指走 (dx, dy) 像素 */
export function panCamera(
  camera: MapCamera,
  dx: number,
  dy: number,
  viewport: Viewport,
  maxZoom: number
): MapCamera {
  return clampCamera(
    {
      zoom: camera.zoom,
      x: camera.x - dx / (viewport.width * camera.zoom),
      y: camera.y - dy / (viewport.height * camera.zoom),
    },
    maxZoom
  );
}

/** 内容坐标（0..1）→ 屏幕坐标（px，相对可视区左上角） */
export function projectPoint(
  camera: MapCamera,
  nx: number,
  ny: number,
  viewport: Viewport
): { x: number; y: number } {
  return {
    x: (nx - camera.x) * viewport.width * camera.zoom + viewport.width / 2,
    y: (ny - camera.y) * viewport.height * camera.zoom + viewport.height / 2,
  };
}

/**
 * 滚轮事件 → 缩放倍率。触控板捏合每次给几个像素，鼠标滚轮一格给 100 以上；
 * 夹住单次增量，两种设备的手感才接近。
 */
export function wheelZoomFactor(deltaY: number, deltaMode: number): number {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 100 : deltaY;
  return Math.exp(-clamp(px, -25, 25) * 0.01);
}

// ─── Hook ──────────────────────────────────────────────────────────────────

/** Safari 的触控板捏合事件，TS DOM 类型里没有 */
interface SafariGestureEvent extends UIEvent {
  scale: number;
  clientX: number;
  clientY: number;
}

type TouchMode = 'idle' | 'watch' | 'pan' | 'page' | 'pinch';

export interface UseMapGesturesOptions {
  /** 可视区尺寸（CSS px）。由调用方量好传进来 */
  viewport: Viewport;
  maxZoom: number;
  /** 按钮一档的倍数 */
  step?: number;
  /** 返回页面时恢复的镜头 */
  initialCamera?: MapCamera;
  onCameraChange?: (camera: MapCamera) => void;
}

export interface UseMapGesturesResult {
  /** 挂到承载地图的 HTML 元素上（不要挂在内部的 SVG 图形上） */
  surfaceRef: (node: HTMLElement | null) => void;
  camera: MapCamera;
  isZoomed: boolean;
  isPanning: boolean;
  canZoomIn: boolean;
  canZoomOut: boolean;
  /** 按钮用；anchor 省略时围绕可视区中心 */
  zoomIn: (anchor?: { x: number; y: number }) => void;
  zoomOut: (anchor?: { x: number; y: number }) => void;
  reset: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** 最近的可纵向滚动的祖先（本项目是 `<main>`） */
function findScroller(node: HTMLElement): HTMLElement | null {
  for (let el = node.parentElement; el; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if (overflowY === 'auto' || overflowY === 'scroll') return el;
  }
  return null;
}

export function useMapGestures({
  viewport,
  maxZoom,
  step = 1.5,
  initialCamera,
  onCameraChange,
}: UseMapGesturesOptions): UseMapGesturesResult {
  const [surface, setSurface] = useState<HTMLElement | null>(null);
  const [camera, setCameraState] = useState<MapCamera>(() =>
    clampCamera(initialCamera ?? FULL_MAP, maxZoom)
  );
  const [isPanning, setIsPanning] = useState(false);

  // 原生监听器只装一次，最新的值通过 ref 读
  const latest = useRef({ camera, viewport, maxZoom, onCameraChange });
  useEffect(() => {
    latest.current.viewport = viewport;
    latest.current.maxZoom = maxZoom;
    latest.current.onCameraChange = onCameraChange;
  }, [viewport, maxZoom, onCameraChange]);
  // iPad 竖放放大到 6× 再转横，上限变成 4×。读的时候再夹，不改存着的值：显示和手势
  // 用的是同一个镜头，不会等下一次拖动才跳；转回竖放还是 6×
  const shownCamera = useMemo(() => clampCamera(camera, maxZoom), [camera, maxZoom]);
  const readCamera = useCallback(
    () => clampCamera(latest.current.camera, latest.current.maxZoom),
    []
  );

  const frame = useRef<number | null>(null);
  /** 正在播放的缩放动画要停在几倍 */
  const zoomTarget = useRef<number | null>(null);
  const stopMotion = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    zoomTarget.current = null;
  }, []);
  useEffect(() => stopMotion, [stopMotion]);

  const setCamera = useCallback((next: MapCamera) => {
    latest.current.camera = next;
    latest.current.onCameraChange?.(next);
    setCameraState(next);
  }, []);

  /** 平滑缩放到 zoom，围绕 (px, py) */
  const animateZoom = useCallback(
    (zoom: number, px: number, py: number) => {
      stopMotion();
      const from = readCamera();
      const target = clamp(zoom, 1, latest.current.maxZoom);
      const at = (z: number) =>
        zoomCameraAt(from, z, px, py, latest.current.viewport, latest.current.maxZoom);
      if (prefersReducedMotion()) {
        setCamera(at(target));
        return;
      }
      let start: number | null = null;
      zoomTarget.current = target;
      const tick = (now: number) => {
        start ??= now;
        const t = Math.min(1, (now - start) / ANIMATION_MS);
        const eased = 1 - (1 - t) ** 3;
        // 倍数按比例插值，放大和缩小看起来一样快
        setCamera(at(t === 1 ? target : from.zoom * (target / from.zoom) ** eased));
        frame.current = t < 1 ? requestAnimationFrame(tick) : null;
        if (t === 1) zoomTarget.current = null;
      };
      frame.current = requestAnimationFrame(tick);
    },
    [setCamera, stopMotion, readCamera]
  );

  const zoomBy = useCallback(
    (factor: number, anchor?: { x: number; y: number }) => {
      const { viewport: vp } = latest.current;
      const current = readCamera();
      // 连按时从上一下的终点接着算，按得快慢结果一样
      let next = (zoomTarget.current ?? current.zoom) * factor;
      // 贴近全图时直接回到全图，不停在 103% 这种位置
      if (factor < 1 && next < 1.1) next = 1;
      animateZoom(next, anchor?.x ?? vp.width / 2, anchor?.y ?? vp.height / 2);
    },
    [animateZoom, readCamera]
  );
  const zoomIn = useCallback(
    (anchor?: { x: number; y: number }) => zoomBy(step, anchor),
    [zoomBy, step]
  );
  const zoomOut = useCallback(
    (anchor?: { x: number; y: number }) => zoomBy(1 / step, anchor),
    [zoomBy, step]
  );
  const reset = useCallback(() => {
    const vp = latest.current.viewport;
    animateZoom(1, vp.width / 2, vp.height / 2);
  }, [animateZoom]);

  useEffect(() => {
    if (!surface) return;

    const local = (clientX: number, clientY: number) => {
      const rect = surface.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    };
    const zoomed = () => readCamera().zoom > 1 + ZOOM_EPSILON;
    const panBy = (dx: number, dy: number) =>
      setCamera(
        panCamera(
          readCamera(), dx, dy,
          latest.current.viewport, latest.current.maxZoom
        )
      );

    // 拖动结束后浏览器仍可能补发一个 click，会误开节点 —— 吃掉它
    let swallowClickUntil = -Infinity;
    const swallowNextClick = () => {
      swallowClickUntil = performance.now() + 350;
    };
    const onClickCapture = (e: MouseEvent) => {
      if (performance.now() > swallowClickUntil) return;
      swallowClickUntil = -Infinity;
      e.stopPropagation();
      e.preventDefault();
    };

    // 手指点一下之后，浏览器还会补发 mousedown / click / dblclick。两次慢一点的单击
    // （300–500ms）也会凑成 dblclick，不拦就变成"点两个节点，图突然放大"
    let lastTouchAt = -Infinity;
    const fromTouch = () => performance.now() - lastTouchAt < 1000;

    // ── 触摸 ────────────────────────────────────────────────────────────────
    let mode: TouchMode = 'idle';
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let startedAt = 0;
    let moved = false;
    let gliding = false;
    let caughtGlide = false;
    let pinchReleasedAt = -Infinity;
    let scroller: HTMLElement | null = null;
    let samples: { t: number; x: number; y: number }[] = [];
    let lastTap: { t: number; x: number; y: number } | null = null;
    let pinch = { distance: 1, midX: 0, midY: 0, camera: readCamera() };

    const trackTouch = (touch: Touch) => {
      startX = lastX = touch.clientX;
      startY = lastY = touch.clientY;
      samples = [{ t: performance.now(), x: lastX, y: lastY }];
    };
    const readPinch = (touches: TouchList) => {
      const [a, b] = [touches[0], touches[1]];
      const mid = local((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
      return {
        distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
        midX: mid.x,
        midY: mid.y,
      };
    };

    const onTouchStart = (e: TouchEvent) => {
      caughtGlide = gliding && frame.current !== null;
      gliding = false;
      stopMotion();
      if (e.touches.length === 2) {
        // 不拦的话 Safari 会把两指当成整页缩放
        if (e.cancelable) e.preventDefault();
        mode = 'pinch';
        moved = true;
        lastTap = null;
        pinch = { ...readPinch(e.touches), camera: readCamera() };
        return;
      }
      if (e.touches.length > 2) {
        mode = 'idle';
        return;
      }
      mode = 'watch';
      moved = false;
      startedAt = performance.now();
      trackTouch(e.touches[0]);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (mode === 'pinch' && e.touches.length >= 2) {
        if (e.cancelable) e.preventDefault();
        const now = readPinch(e.touches);
        const { viewport: vp, maxZoom: max } = latest.current;
        const scaled = zoomCameraAt(
          pinch.camera,
          pinch.camera.zoom * (now.distance / pinch.distance),
          pinch.midX, pinch.midY, vp, max
        );
        // 两指一起移动时，图跟着中点走
        setCamera(panCamera(scaled, now.midX - pinch.midX, now.midY - pinch.midY, vp, max));
        return;
      }
      if (e.touches.length !== 1 || mode === 'idle') return;
      const touch = e.touches[0];
      if (mode === 'pinch') {
        // 抬起一根手指的 touchend 没收到：从这里重新开始，不拿旧坐标算位移
        trackTouch(touch);
        pinchReleasedAt = performance.now();
        mode = 'watch';
        return;
      }

      if (mode === 'watch') {
        const dx = touch.clientX - startX;
        const dy = touch.clientY - startY;
        if (Math.hypot(dx, dy) < TOUCH_SLOP) return;
        moved = true;
        // 全图时没有可平移的内容，浏览器正常滚页面（surface 的 touch-action: pan-y）
        if (!zoomed()) {
          mode = 'idle';
          return;
        }
        const current = readCamera();
        const after = panCamera(
          current, 0, dy, latest.current.viewport, latest.current.maxZoom
        );
        const stuck = Math.abs(after.y - current.y) < 1e-6;
        // 图已经到上 / 下边，继续往外推就滚页面，免得放大之后整页滑不动
        mode = Math.abs(dy) > Math.abs(dx) && stuck ? 'page' : 'pan';
        scroller = mode === 'page' ? findScroller(surface) : null;
        if (mode === 'pan') setIsPanning(true);
      }

      if (e.cancelable) e.preventDefault();
      const dx = touch.clientX - lastX;
      const dy = touch.clientY - lastY;
      lastX = touch.clientX;
      lastY = touch.clientY;
      samples.push({ t: performance.now(), x: lastX, y: lastY });
      if (samples.length > 8) samples.shift();
      if (mode === 'page') scroller?.scrollBy(0, -dy);
      else panBy(dx, dy);
    };

    const startInertia = () => {
      if (performance.now() - pinchReleasedAt < PINCH_RELEASE_MS) return;
      const recent = samples.filter((s) => performance.now() - s.t < 80);
      if (recent.length < 2 || prefersReducedMotion()) return;
      const first = recent[0];
      const last = recent[recent.length - 1];
      const dt = Math.max(1, last.t - first.t);
      let vx = (last.x - first.x) / dt;
      let vy = (last.y - first.y) / dt;
      const viaPage = mode === 'page' ? scroller : null;
      let previous: number | null = null;
      const tick = (now: number) => {
        const elapsed = previous === null ? 16 : Math.min(48, now - previous);
        previous = now;
        if (viaPage) viaPage.scrollBy(0, -vy * elapsed);
        else panBy(vx * elapsed, vy * elapsed);
        const decay = Math.exp(-elapsed / INERTIA_TAU_MS);
        vx *= decay;
        vy *= decay;
        frame.current =
          Math.hypot(vx, vy) > INERTIA_MIN_SPEED ? requestAnimationFrame(tick) : null;
      };
      gliding = true;
      frame.current = requestAnimationFrame(tick);
    };

    const onTouchEnd = (e: TouchEvent) => {
      lastTouchAt = performance.now();
      if (e.touches.length === 1 && mode === 'pinch') {
        // 捏合后抬起一根手指：剩下那根走远一点才算继续拖
        trackTouch(e.touches[0]);
        pinchReleasedAt = performance.now();
        mode = zoomed() ? 'watch' : 'idle';
        return;
      }
      if (e.touches.length > 0) return;
      setIsPanning(false);

      if (moved) {
        if (mode === 'pan' || mode === 'page') startInertia();
        if (mode !== 'idle') swallowNextClick();
        mode = 'idle';
        lastTap = null;
        return;
      }

      mode = 'idle';
      if (caughtGlide) {
        // 这一下是按住正在滑的图，不是选中，也不算双击的第一下
        swallowNextClick();
        lastTap = null;
        return;
      }
      const now = performance.now();
      const isTap = now - startedAt < DOUBLE_TAP_MS;
      if (
        isTap && lastTap &&
        now - lastTap.t < DOUBLE_TAP_MS &&
        Math.hypot(startX - lastTap.x, startY - lastTap.y) < DOUBLE_TAP_RADIUS
      ) {
        // 拦掉第二下的 click，否则第一下刚选中的节点又被取消
        if (e.cancelable) e.preventDefault();
        lastTap = null;
        const at = local(startX, startY);
        animateZoom(zoomed() ? 1 : DOUBLE_TAP_ZOOM, at.x, at.y);
        return;
      }
      lastTap = isTap ? { t: now, x: startX, y: startY } : null;
    };

    const onTouchCancel = () => {
      mode = 'idle';
      lastTap = null;
      setIsPanning(false);
    };

    // ── 鼠标 / 触控板 ───────────────────────────────────────────────────────
    let drag: { x: number; y: number; active: boolean } | null = null;

    const onMouseMove = (e: MouseEvent) => {
      if (!drag) return;
      // 松开时没收到 mouseup（比如弹出了菜单）：不要让图一直跟着鼠标
      if ((e.buttons & 1) === 0) {
        endDrag();
        return;
      }
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.active) {
        if (Math.hypot(dx, dy) < MOUSE_SLOP) return;
        drag.active = true;
        setIsPanning(true);
      }
      drag.x = e.clientX;
      drag.y = e.clientY;
      panBy(dx, dy);
    };
    const endDrag = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', endDrag);
      if (drag?.active) {
        swallowNextClick();
        setIsPanning(false);
      }
      drag = null;
    };
    const onMouseDown = (e: MouseEvent) => {
      // Mac 上 Ctrl + 单击是右键菜单
      if (e.button !== 0 || e.ctrlKey || !zoomed() || fromTouch()) return;
      stopMotion();
      drag = { x: e.clientX, y: e.clientY, active: false };
      // 挂在 window 上：拖出图框也不断
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', endDrag);
    };
    const onDoubleClick = (e: MouseEvent) => {
      if (fromTouch()) return;
      const at = local(e.clientX, e.clientY);
      const factor = e.shiftKey || e.altKey ? 0.5 : 2;
      const next = readCamera().zoom * factor;
      animateZoom(next < 1.1 ? 1 : next, at.x, at.y);
    };

    const zoomNow = (zoom: number, clientX: number, clientY: number) => {
      stopMotion();
      const at = local(clientX, clientY);
      setCamera(
        zoomCameraAt(
          readCamera(), zoom, at.x, at.y,
          latest.current.viewport, latest.current.maxZoom
        )
      );
    };
    const onWheel = (e: WheelEvent) => {
      // 触控板捏合在 Chrome / Firefox / Edge 里就是带 ctrlKey 的 wheel。
      // 不带修饰键的滚轮留给页面，图不拦
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomNow(
        readCamera().zoom * wheelZoomFactor(e.deltaY, e.deltaMode),
        e.clientX, e.clientY
      );
    };

    // Safari 触控板捏合。iOS 触摸时也会发同名事件，那时已经由 touch 处理，只拦默认行为
    let gestureStartZoom = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureStartZoom = readCamera().zoom;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      if (mode === 'pinch') return;
      const g = e as SafariGestureEvent;
      zoomNow(gestureStartZoom * g.scale, g.clientX, g.clientY);
    };

    const active = { passive: false } as const;
    surface.addEventListener('click', onClickCapture, true);
    surface.addEventListener('touchstart', onTouchStart, active);
    surface.addEventListener('touchmove', onTouchMove, active);
    surface.addEventListener('touchend', onTouchEnd, active);
    surface.addEventListener('touchcancel', onTouchCancel);
    surface.addEventListener('mousedown', onMouseDown);
    surface.addEventListener('dblclick', onDoubleClick);
    surface.addEventListener('wheel', onWheel, active);
    surface.addEventListener('gesturestart', onGestureStart, active);
    surface.addEventListener('gesturechange', onGestureChange, active);
    return () => {
      endDrag();
      surface.removeEventListener('click', onClickCapture, true);
      surface.removeEventListener('touchstart', onTouchStart);
      surface.removeEventListener('touchmove', onTouchMove);
      surface.removeEventListener('touchend', onTouchEnd);
      surface.removeEventListener('touchcancel', onTouchCancel);
      surface.removeEventListener('mousedown', onMouseDown);
      surface.removeEventListener('dblclick', onDoubleClick);
      surface.removeEventListener('wheel', onWheel);
      surface.removeEventListener('gesturestart', onGestureStart);
      surface.removeEventListener('gesturechange', onGestureChange);
    };
  }, [surface, setCamera, stopMotion, animateZoom, readCamera]);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '+' || e.key === '=') zoomIn();
      else if (e.key === '-') zoomOut();
      else if (e.key === '0') reset();
      else {
        const dir = {
          ArrowLeft: [1, 0],
          ArrowRight: [-1, 0],
          ArrowUp: [0, 1],
          ArrowDown: [0, -1],
        }[e.key];
        const { viewport: vp, maxZoom: max } = latest.current;
        const current = readCamera();
        if (!dir || current.zoom <= 1 + ZOOM_EPSILON) return;
        stopMotion();
        setCamera(
          panCamera(
            current,
            dir[0] * vp.width * KEY_PAN_RATIO,
            dir[1] * vp.height * KEY_PAN_RATIO,
            vp, max
          )
        );
      }
      e.preventDefault();
    },
    [zoomIn, zoomOut, reset, setCamera, stopMotion, readCamera]
  );

  return useMemo(
    () => ({
      surfaceRef: setSurface,
      camera: shownCamera,
      isZoomed: shownCamera.zoom > 1 + ZOOM_EPSILON,
      isPanning,
      canZoomIn: shownCamera.zoom < maxZoom - ZOOM_EPSILON,
      canZoomOut: shownCamera.zoom > 1 + ZOOM_EPSILON,
      zoomIn,
      zoomOut,
      reset,
      onKeyDown,
    }),
    [shownCamera, isPanning, maxZoom, zoomIn, zoomOut, reset, onKeyDown]
  );
}
