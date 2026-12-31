/**
 * public/duo-fullscreen.js：只在 iPhone Duo 上打开全屏设置，其他设备一个字都不能改。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import html from '../../index.html?raw';
import script from '../../public/duo-fullscreen.js?raw';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 27_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1';
const VIEWPORT = '<meta name="viewport" content="width=device-width, viewport-fit=cover">';
// 构建插件把它写在 <head> 最后，脚本运行时还没解析到
const MANIFEST = '<link rel="manifest" href="/manifest.webmanifest">';

function run(
  width: number,
  height: number,
  { userAgent = IPHONE, standalone = true }: { userAgent?: string; standalone?: boolean } = {}
) {
  vi.stubGlobal('screen', { width, height });
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  Object.defineProperty(navigator, 'standalone', { value: standalone, configurable: true });
  new Function(script)();
  document.head.insertAdjacentHTML('beforeend', MANIFEST);
  document.dispatchEvent(new Event('DOMContentLoaded'));
  // 每次打开都会有
  window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: false }));
}
const content = (name: string) =>
  document.querySelector(`meta[name="${name}"]`)?.getAttribute('content');
const manifest = () => document.querySelector('link[rel="manifest"]')?.getAttribute('href');

describe('duo-fullscreen.js', () => {
  let before: string;
  beforeEach(() => {
    before = document.head.innerHTML;
    document.head.innerHTML = VIEWPORT;
  });
  afterEach(() => {
    document.head.innerHTML = before;
    document.documentElement.className = '';
    Reflect.deleteProperty(navigator, 'standalone');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ['竖放', 466, 678],
    ['系统把宽高对调', 678, 466],
    ['展开着打开，报内屏的尺寸', 669, 951],
  ])('iPhone Duo（%s）：透明状态栏、四边延伸、全屏 manifest', (_name, width, height) => {
    run(width, height);
    expect(content('apple-mobile-web-app-status-bar-style')).toBe('black-translucent');
    expect(content('apple-mobile-web-app-capable')).toBe('yes');
    expect(content('viewport')).toMatch(/^width=device-width, viewport-fit=cover, .*viewport-fit-right=cover/);
    expect(manifest()).toBe('/manifest-duo.webmanifest');
    expect(document.documentElement.className).toBe('duo-fullscreen duo-app');
  });

  it('Duo 的 Safari 标签页：准备好添加到主屏幕要读的设置，但不改 viewport', () => {
    run(466, 678, { standalone: false });
    expect(content('viewport')).toBe('width=device-width, viewport-fit=cover');
    expect(document.documentElement.className).toBe('duo-fullscreen');
    expect(content('apple-mobile-web-app-status-bar-style')).toBe('black-translucent');
    expect(manifest()).toBe('/manifest-duo.webmanifest');
  });

  it.each([
    ['iPhone 17', 402, 874, IPHONE],
    ['电脑', 1440, 900, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'],
    ['尺寸碰巧一样的别的设备', 466, 678, 'Mozilla/5.0 (Linux; Android 16)'],
  ])('%s：什么都不改', (_name, width, height, userAgent) => {
    run(width, height, { userAgent });
    expect(document.head.innerHTML).toBe(VIEWPORT + MANIFEST);
    expect(document.documentElement.className).toBe('');
  });

  describe('铺满整块屏', () => {
    const root = document.documentElement;
    const box = (top: number, bottom: number) => ({ top, bottom }) as DOMRect;
    /** 屏幕高 screen，系统给的视口高 viewport；页面跟屏幕一样高，已经滚到 scrollY */
    function open(width: number, screen: number, viewport: number, scrollY = 0) {
      const page = { scrollY, width, viewport };
      Object.defineProperty(root, 'clientWidth', { get: () => page.width, configurable: true });
      vi.spyOn(window, 'innerWidth', 'get').mockImplementation(() => page.width);
      vi.spyOn(window, 'innerHeight', 'get').mockImplementation(() => page.viewport);
      vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { height: viewport, scale: 1 }));
      vi.stubGlobal('scrollBy', ({ top }: { top: number }) => {
        page.scrollY = Math.min(screen - page.viewport, Math.max(0, page.scrollY + top));
      });
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        if (this === root) return box(-page.scrollY, screen - page.scrollY);
        return this.style.bottom ? box(page.viewport, page.viewport) : box(0, 0);
      });
      // 只有量 100vh 的那个元素会用到
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(screen);
      run(466, 678);
      return page;
    }
    const shift = () => root.style.getPropertyValue('--fixed-shift');
    const appClass = () => root.classList.contains('duo-app');

    beforeEach(() => {
      vi.useFakeTimers();
      localStorage.clear();
    });
    afterEach(() => {
      vi.useRealTimers();
      root.removeAttribute('style');
      Reflect.deleteProperty(root, 'clientWidth');
      document.body.innerHTML = '';
      localStorage.clear();
    });

    it('展开横放，视口短 82px、页面被往下推：拉回屏幕顶', () => {
      const page = open(951, 669, 587);
      vi.advanceTimersByTime(1000);
      expect(page.scrollY).toBe(82);
      expect(shift()).toBe('82px');
    });

    it('系统不让动：页面改成跟短了的视口一样高，换了尺寸再试', () => {
      const page = open(951, 669, 587);
      vi.stubGlobal('scrollBy', () => {});
      vi.advanceTimersByTime(2000);
      expect(root.style.getPropertyValue('--screen-height')).toBe('100dvh');
      vi.stubGlobal('scrollBy', () => (page.scrollY = 82));
      window.dispatchEvent(new Event('resize'));
      expect(root.style.getPropertyValue('--screen-height')).toBe('');
      expect(page.scrollY).toBe(82);
      vi.advanceTimersByTime(2000);
      expect(root.style.getPropertyValue('--screen-height')).toBe('');
    });

    it('手指带着页面动的时候不抢，松手再拉回来', () => {
      const page = open(951, 669, 587, 82);
      vi.advanceTimersByTime(1000);
      document.dispatchEvent(new Event('touchstart'));
      page.scrollY = 73;
      window.dispatchEvent(new Event('scroll'));
      expect(page.scrollY).toBe(73);
      document.dispatchEvent(Object.assign(new Event('touchend'), { touches: [] }));
      expect(page.scrollY).toBe(82);
    });

    it('视口正常：一点都不动', () => {
      const page = open(669, 951, 951);
      vi.advanceTimersByTime(1000);
      expect(page.scrollY).toBe(0);
      expect(shift()).toBe('0px');
    });

    it('键盘开着：不动，收起来再对齐', () => {
      const page = open(951, 669, 587);
      Object.assign(window.visualViewport!, { height: 300 });
      vi.advanceTimersByTime(1000);
      expect(page.scrollY).toBe(0);
      Object.assign(window.visualViewport!, { height: 587 });
      window.visualViewport!.dispatchEvent(new Event('resize'));
      expect(page.scrollY).toBe(82);
    });

    it('画廊的公开页整页滚动：不动它的位置', () => {
      root.classList.add('scrollable-page');
      const page = open(951, 669, 587);
      vi.advanceTimersByTime(1000);
      expect(page.scrollY).toBe(0);
      expect(shift()).toBe('0px');
    });

    it('刚打开：先等系统自己把视口补齐，不抢着动', () => {
      const page = open(669, 951, 869);
      vi.advanceTimersByTime(300);
      expect(page.scrollY).toBe(0);
      page.viewport = 951;
      window.dispatchEvent(new Event('resize'));
      vi.advanceTimersByTime(2000);
      expect(page.scrollY).toBe(0);
    });

    it('切到别的 app 再回来，视口短了但没有 resize 事件：也拉回来', () => {
      const page = open(951, 669, 669);
      vi.advanceTimersByTime(2000);
      // 手指按着的东西被换掉了，touchend 到不了 document
      document.dispatchEvent(new Event('touchstart'));
      page.viewport = 587;
      document.dispatchEvent(new Event('visibilitychange'));
      expect(page.scrollY).toBe(82);
      expect(shift()).toBe('82px');
    });

    it.each(['touchcancel', 'focusout'])('%s 以后再对齐一次', (type) => {
      const page = open(951, 669, 669);
      vi.advanceTimersByTime(2000);
      page.viewport = 587;
      document.dispatchEvent(Object.assign(new Event(type), { touches: [] }));
      expect(page.scrollY).toBe(82);
    });

    it('双指放大：不挪页面，缩回来再对齐；innerWidth 经过 594 也不会当成旧图标', () => {
      const page = open(669, 951, 951);
      vi.advanceTimersByTime(2000);
      page.viewport = 869;
      vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(594);
      Object.assign(window.visualViewport!, { scale: 1.126 });
      window.visualViewport!.dispatchEvent(new Event('resize'));
      window.dispatchEvent(new Event('scroll'));
      vi.advanceTimersByTime(2000);
      expect(page.scrollY).toBe(0);
      expect(appClass()).toBe(true);
      vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(669);
      Object.assign(window.visualViewport!, { scale: 1 });
      window.visualViewport!.dispatchEvent(new Event('resize'));
      expect(page.scrollY).toBe(82);
      expect(appClass()).toBe(true);
    });

    it('更新以前添加的图标：系统自己留了一条，不加 duo-app；展开以后按外屏见到的算', () => {
      const page = open(382, 678, 678);
      expect(appClass()).toBe(false);
      const turn = (width: number, viewport: number) => {
        Object.assign(page, { width, viewport });
        window.dispatchEvent(new Event('resize'));
        return appClass();
      };
      expect(turn(669, 869)).toBe(false);
      // 重新添加过
      expect(turn(466, 678)).toBe(true);
      expect(turn(669, 869)).toBe(true);
    });

    it.each([
      ['旧图标', 869, false],
      ['新图标，视口正好短着', 951, true],
    ])('第一次打开就是展开竖放（%s）：看 100vh 有多高', (_name, fullHeight, filling) => {
      const page = open(669, fullHeight, 869);
      vi.advanceTimersByTime(2000);
      expect(appClass()).toBe(filling);
      expect(page.scrollY).toBe(filling ? 82 : 0);
    });
  });

  it('index.html 引用了它', () => {
    expect(html).toContain('<script src="/duo-fullscreen.js"></script>');
  });
});
