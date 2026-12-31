// iPhone Duo：让主屏幕 app 铺满整块屏，不留系统那一栏（真机 iOS 27.3.1 试过，2026-12-31）。
//
// 默认设置下外屏右边 84pt、展开竖放顶上 82pt 归系统，网页进不去。下面这组设置一起打开后，
// 页面铺满整块屏，时间和电量浮在角上，让开它们的样式见 src/index.css 的 --clock-*。
//
// 只给 Duo：普通 iPhone 用透明状态栏没有好处（顶上本来就要让开，底部还会短一截）。
// iOS 只在「添加到主屏幕」那一刻读状态栏样式和 manifest，所以装过的图标要删掉重新添加才生效。
// 添加时 Safari 里开着的必须已经是新版页面（见 docs/style-guide.md）。
(function () {
  // iOS 的 screen 不随旋转和展开变，真机上量到的一直是外屏竖放的尺寸。
  // 展开着打开时会不会报内屏的尺寸没有量过，两种都认
  var size = Math.min(screen.width, screen.height) + 'x' + Math.max(screen.width, screen.height);
  if (!/iPhone/.test(navigator.userAgent) || (size !== '466x678' && size !== '669x951')) return;

  function meta(name, content) {
    var el = document.createElement('meta');
    el.name = name;
    el.content = content;
    document.head.appendChild(el);
  }
  // 样式只认这个类（src/index.css），别的设备上没有它，布局跟以前一样
  document.documentElement.classList.add('duo-fullscreen');

  meta('mobile-web-app-capable', 'yes');
  meta('apple-mobile-web-app-capable', 'yes');
  meta('apple-mobile-web-app-status-bar-style', 'black-translucent');

  // viewport 每次打开都会读。只在主屏幕 app 里加：Safari 标签页的侧边是浏览器自己的按钮
  var viewport = document.querySelector('meta[name="viewport"]');
  if (navigator.standalone === true) {
    // 页面铺满整块屏时才成立的样式认这个类。不用 display-mode 媒体查询：真机上 fullscreen 不匹配，
    // standalone 没有验证过，navigator.standalone 是 true
    document.documentElement.classList.add('duo-app');
    if (viewport) {
      viewport.content +=
        ', viewport-fit-top=cover, viewport-fit-right=cover, viewport-fit-bottom=cover, viewport-fit-left=cover';
    }
  }

  // manifest 的 <link> 由构建插件写在 <head> 末尾，这时还没解析到
  document.addEventListener('DOMContentLoaded', function () {
    var link = document.querySelector('link[rel="manifest"]');
    if (link) link.href = '/manifest-duo.webmanifest';
  }, { once: true });
})();
