import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createEvent, fireEvent, render, screen } from '@testing-library/react';
import {
  FULL_MAP,
  clampCamera,
  panCamera,
  projectPoint,
  useMapGestures,
  wheelZoomFactor,
  zoomCameraAt,
  type MapCamera,
} from './useMapGestures';

const VIEW = { width: 400, height: 200 };
const MAX = 8;

describe('镜头运算', () => {
  it('全图时怎么平移都不动', () => {
    expect(panCamera(FULL_MAP, 300, -300, VIEW, MAX)).toEqual(FULL_MAP);
  });

  it('可视区不会跑到内容外面', () => {
    expect(clampCamera({ zoom: 2, x: 0, y: 1 }, MAX)).toEqual({ zoom: 2, x: 0.25, y: 0.75 });
    expect(clampCamera({ zoom: 99, x: 0.5, y: 0.5 }, MAX).zoom).toBe(MAX);
    expect(clampCamera({ zoom: 0.3, x: 0.9, y: 0.1 }, MAX)).toEqual(FULL_MAP);
  });

  it('围绕某一点缩放：那一点下面的内容不动', () => {
    const [px, py] = [150, 90];
    const from: MapCamera = { zoom: 2, x: 0.5, y: 0.5 };
    // 屏幕点 → 内容坐标
    const nx = from.x + (px - VIEW.width / 2) / (VIEW.width * from.zoom);
    const ny = from.y + (py - VIEW.height / 2) / (VIEW.height * from.zoom);
    const to = zoomCameraAt(from, 5, px, py, VIEW, MAX);
    const after = projectPoint(to, nx, ny, VIEW);
    expect(after.x).toBeCloseTo(px);
    expect(after.y).toBeCloseTo(py);
  });

  it('平移 1:1 跟手', () => {
    const from: MapCamera = { zoom: 4, x: 0.5, y: 0.5 };
    const before = projectPoint(from, 0.5, 0.5, VIEW);
    const after = projectPoint(panCamera(from, 30, -20, VIEW, MAX), 0.5, 0.5, VIEW);
    expect(after.x - before.x).toBeCloseTo(30);
    expect(after.y - before.y).toBeCloseTo(-20);
  });

  it('滚轮：向上放大，鼠标一格不会跳太多', () => {
    expect(wheelZoomFactor(-10, 0)).toBeGreaterThan(1);
    expect(wheelZoomFactor(10, 0)).toBeLessThan(1);
    expect(wheelZoomFactor(-120, 0)).toBeLessThan(1.3);
    // 按行计的滚轮
    expect(wheelZoomFactor(-1, 1)).toBeGreaterThan(1.1);
  });
});

// ─── hook ──────────────────────────────────────────────────────────────────

function Harness({
  onClick = () => {},
  maxZoom = MAX,
}: {
  onClick?: () => void;
  maxZoom?: number;
}) {
  const { surfaceRef, camera, zoomIn, zoomOut, onKeyDown } = useMapGestures({
    viewport: VIEW,
    maxZoom,
  });
  return (
    <main style={{ overflowY: 'auto' }}>
      <div data-testid="surface" ref={surfaceRef} onKeyDown={onKeyDown}>
        <button type="button" onClick={onClick}>
          node
        </button>
      </div>
      <output data-testid="cam">{JSON.stringify(camera)}</output>
      <button type="button" onClick={() => zoomIn()}>
        in
      </button>
      <button type="button" onClick={() => zoomOut()}>
        out
      </button>
    </main>
  );
}

const camera = (): MapCamera => JSON.parse(screen.getByTestId('cam').textContent!);
const surface = () => screen.getByTestId('surface');
const pts = (...list: [number, number][]) =>
  list.map(([clientX, clientY], identifier) => ({ identifier, clientX, clientY }));
const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...list: [number, number][]) =>
  fireEvent[type](surface(), { touches: pts(...list), cancelable: true });

describe('useMapGestures', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout'] });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, right: 400, bottom: 200, width: 400, height: 200, x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const settle = (ms = 400) => act(() => vi.advanceTimersByTime(ms));
  const pinch = () => {
    touch('touchStart', [150, 100], [250, 100]);
    touch('touchMove', [100, 100], [300, 100]);
    touch('touchEnd');
    settle();
  };
  const tap = (x: number, y: number) => {
    touch('touchStart', [x, y]);
    settle(30);
    return touch('touchEnd');
  };

  it('全图时单指滑动不拦浏览器：页面照常滚，图不动', () => {
    render(<Harness />);
    touch('touchStart', [200, 150]);
    // fireEvent 返回 false = 调用了 preventDefault
    expect(touch('touchMove', [200, 100])).toBe(true);
    touch('touchEnd');
    settle();
    expect(camera()).toEqual(FULL_MAP);
  });

  it('双指捏合放大，并拦住整页缩放', () => {
    render(<Harness />);
    expect(touch('touchStart', [150, 100], [250, 100])).toBe(false);
    expect(touch('touchMove', [100, 100], [300, 100])).toBe(false);
    touch('touchEnd');
    settle();
    expect(camera().zoom).toBeCloseTo(2);
  });

  it('放大后单指拖动平移，拖到上下边缘改为滚页面', () => {
    render(<Harness />);
    pinch();
    touch('touchStart', [200, 100]);
    expect(touch('touchMove', [160, 100])).toBe(false);
    settle(200);
    touch('touchEnd');
    settle();
    expect(camera().x).toBeCloseTo(0.55);

    // 一直拖到底边
    touch('touchStart', [200, 100]);
    touch('touchMove', [200, -200]);
    settle(200);
    touch('touchEnd');
    settle();
    expect(camera().y).toBeCloseTo(0.75);
    const scrollBy = vi.fn();
    screen.getByRole('main').scrollBy = scrollBy;
    touch('touchStart', [200, 100]);
    touch('touchMove', [200, 60]);
    expect(scrollBy).toHaveBeenCalledWith(0, 40);
    expect(camera().y).toBeCloseTo(0.75);
  });

  it('捏合完先抬起一根手指：剩下那根的抖动不平移，也不甩出去', () => {
    render(<Harness />);
    touch('touchStart', [150, 100], [250, 100]);
    touch('touchMove', [100, 100], [300, 100]);
    const pinched = camera();
    touch('touchEnd', [300, 100]);
    touch('touchMove', [304, 100]);
    expect(camera()).toEqual(pinched);
    // 走远一点才算拖；刚捏完就松手没有惯性
    touch('touchMove', [280, 100]);
    touch('touchMove', [260, 100]);
    const dragged = camera();
    expect(dragged.x).toBeGreaterThan(pinched.x);
    touch('touchEnd');
    settle(600);
    expect(camera()).toEqual(dragged);
  });

  it('抬起一根手指的事件没收到：不会按旧坐标跳一下', () => {
    render(<Harness />);
    touch('touchStart', [150, 100], [250, 100]);
    touch('touchMove', [100, 100], [300, 100]);
    const pinched = camera();
    touch('touchMove', [300, 100]);
    expect(camera()).toEqual(pinched);
    touch('touchMove', [280, 100]);
    expect(camera().x - pinched.x).toBeCloseTo(20 / (VIEW.width * 2));
  });

  it('图还在滑时点一下：只是停住，不选中，也不算双击的第一下', () => {
    const onClick = vi.fn();
    render(<Harness onClick={onClick} />);
    pinch();
    const fling = () => {
      touch('touchStart', [300, 100]);
      settle(10);
      touch('touchMove', [280, 100]);
      settle(10);
      touch('touchMove', [260, 100]);
      touch('touchEnd');
      settle(40);
    };
    fling();
    const node = screen.getByText('node');
    tap(200, 100);
    fireEvent.click(node);
    expect(onClick).not.toHaveBeenCalled();
    const stopped = camera();
    settle(100);
    expect(camera()).toEqual(stopped);
    // 接着的一下是普通点击，图不缩放
    tap(200, 100);
    settle(500);
    fireEvent.click(node);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(camera()).toEqual(stopped);
  });

  it('转屏后放大上限变小：显示和手势立刻用同一个倍数，转回来还原', () => {
    const { rerender } = render(<Harness maxZoom={6} />);
    for (let i = 0; i < 6; i++) fireEvent.click(screen.getByText('in'));
    settle();
    expect(camera().zoom).toBeCloseTo(6);
    rerender(<Harness maxZoom={4} />);
    expect(camera().zoom).toBe(4);
    const { x } = camera();
    touch('touchStart', [200, 100]);
    touch('touchMove', [180, 100]);
    expect(camera().x - x).toBeCloseTo(20 / (VIEW.width * 4));
  });

  it('连按两次放大，按得多快结果都一样', () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('in'));
    settle(50);
    fireEvent.click(screen.getByText('in'));
    settle();
    expect(camera().zoom).toBeCloseTo(2.25);
  });

  it('双击放大到 2.5×，再双击回全图', () => {
    render(<Harness />);
    tap(200, 100);
    settle(80);
    // 第二下的 click 要拦掉
    expect(tap(202, 101)).toBe(false);
    settle();
    expect(camera().zoom).toBeCloseTo(2.5);
    settle(1000);
    tap(200, 100);
    settle(80);
    tap(200, 100);
    settle();
    expect(camera()).toEqual(FULL_MAP);
  });

  it('两次慢一点的单击不会放大（浏览器会补发 dblclick）', () => {
    render(<Harness />);
    tap(100, 100);
    settle(400);
    tap(110, 100);
    fireEvent.doubleClick(surface(), { clientX: 110, clientY: 100 });
    settle();
    expect(camera()).toEqual(FULL_MAP);
  });

  it('普通滚轮归页面，Ctrl + 滚轮才缩放', () => {
    render(<Harness />);
    expect(fireEvent.wheel(surface(), { deltaY: -100, cancelable: true })).toBe(true);
    expect(camera()).toEqual(FULL_MAP);
    // happy-dom 的 WheelEvent 不带鼠标字段，手动补
    const zoomWheel = createEvent.wheel(surface(), { deltaY: -100, cancelable: true });
    Object.assign(zoomWheel, { ctrlKey: true, clientX: 0, clientY: 0 });
    expect(fireEvent(surface(), zoomWheel)).toBe(false);
    settle();
    expect(camera().zoom).toBeGreaterThan(1.1);
    // 围绕光标（左上角）
    expect(camera().x).toBeLessThan(0.5);
  });

  it('鼠标从节点上开始拖：平移，不触发节点的 click', () => {
    const onClick = vi.fn();
    render(<Harness onClick={onClick} />);
    fireEvent.doubleClick(surface(), { clientX: 200, clientY: 100 });
    settle();
    const { zoom, x } = camera();
    expect(zoom).toBeGreaterThan(1);
    const node = screen.getByText('node');
    fireEvent.mouseDown(node, { button: 0, clientX: 200, clientY: 100 });
    fireEvent.mouseMove(window, { buttons: 1, clientX: 180, clientY: 100 });
    fireEvent.mouseUp(window, { clientX: 180, clientY: 100 });
    fireEvent.click(node);
    expect(camera().x).toBeGreaterThan(x);
    expect(onClick).not.toHaveBeenCalled();
    // 没拖就是普通点击
    settle(500);
    fireEvent.mouseDown(node, { button: 0, clientX: 200, clientY: 100 });
    fireEvent.mouseUp(window, { clientX: 200, clientY: 100 });
    fireEvent.click(node);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('没收到 mouseup（弹出过菜单）：图不会一直跟着鼠标；Ctrl + 单击不算拖', () => {
    render(<Harness />);
    fireEvent.doubleClick(surface(), { clientX: 200, clientY: 100 });
    settle();
    const before = camera();
    fireEvent.mouseDown(surface(), { button: 0, clientX: 200, clientY: 100 });
    fireEvent.mouseMove(window, { buttons: 0, clientX: 150, clientY: 100 });
    fireEvent.mouseMove(window, { buttons: 0, clientX: 100, clientY: 100 });
    expect(camera()).toEqual(before);
    fireEvent.mouseDown(surface(), { button: 0, ctrlKey: true, clientX: 200, clientY: 100 });
    fireEvent.mouseMove(window, { buttons: 1, clientX: 150, clientY: 100 });
    expect(camera()).toEqual(before);
  });

  it('按钮和键盘：缩小贴近全图时直接回到全图', () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('in'));
    settle();
    expect(camera().zoom).toBeCloseTo(1.5);
    fireEvent.click(screen.getByText('out'));
    settle();
    expect(camera()).toEqual(FULL_MAP);
    fireEvent.keyDown(surface(), { key: '+' });
    settle();
    expect(camera().zoom).toBeGreaterThan(1);
    fireEvent.keyDown(surface(), { key: '0' });
    settle();
    expect(camera()).toEqual(FULL_MAP);
  });
});
