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

  it('index.html 引用了它', () => {
    expect(html).toContain('<script src="/duo-fullscreen.js"></script>');
  });
});
