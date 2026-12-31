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
      const page = { scrollY };
      vi.stubGlobal('innerWidth', width);
      vi.stubGlobal('innerHeight', viewport);
      vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { height: viewport }));
      vi.stubGlobal('scrollBy', ({ top }: { top: number }) => {
        page.scrollY = Math.min(screen - viewport, Math.max(0, page.scrollY + top));
      });
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        if (this === root) return box(-page.scrollY, screen - page.scrollY);
        return this.style.bottom ? box(viewport, viewport) : box(0, 0);
      });
      run(466, 678);
      return page;
    }
    const shift = () => root.style.getPropertyValue('--fixed-shift');

    beforeEach(() => {
      vi.useFakeTimers();
      localStorage.clear();
    });
    afterEach(() => {
      vi.useRealTimers();
      root.removeAttribute('style');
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

    it('更新以前添加的图标：系统自己留了一条，不加 duo-app；展开以后分不出来，按外屏见到的算', () => {
      open(382, 678, 678);
      expect(root.className).toBe('duo-fullscreen');
      vi.stubGlobal('innerWidth', 669);
      window.dispatchEvent(new Event('resize'));
      expect(root.className).toBe('duo-fullscreen');
      vi.stubGlobal('innerWidth', 466);
      window.dispatchEvent(new Event('resize'));
      vi.stubGlobal('innerWidth', 669);
      window.dispatchEvent(new Event('resize'));
      expect(root.className).toBe('duo-fullscreen duo-app');
    });
  });

  it('index.html 引用了它', () => {
    expect(html).toContain('<script src="/duo-fullscreen.js"></script>');
  });
});
