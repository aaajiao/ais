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
    if (viewport) {
      viewport.content +=
        ', viewport-fit-top=cover, viewport-fit-right=cover, viewport-fit-bottom=cover, viewport-fit-left=cover';
    }
    fillScreen();
  }

  // manifest 的 <link> 由构建插件写在 <head> 末尾，这时还没解析到
  document.addEventListener('DOMContentLoaded', function () {
    var link = document.querySelector('link[rel="manifest"]');
    if (link) link.href = '/manifest-duo.webmanifest';
  }, { once: true });

  // 让页面一直铺满整块屏。
  //
  // 展开着切到别的 app 再回来（发一张截图就会），iOS 会把视口改短 82px，inset 报成 0，一直到合上
  // 才恢复，刷新也没用（WebKit bug 313800）。这时根元素还是整块屏那么高，比视口长 82px，于是整页能上下
  // 动 82px：停在下面时，屏幕上面空出一条（真机截图：展开横放）。这里把它拉回屏幕顶。
  function fillScreen() {
    var root = document.documentElement;
    var KEY = 'duo-reserved-strip';
    var top, bottom;
    var touching = false;

    // 页面铺满整块屏时才成立的样式认 duo-app 这个类。不用 display-mode 媒体查询：真机上 fullscreen 不匹配，
    // standalone 没有验证过，navigator.standalone 是 true。
    // 更新以前添加的图标还是默认设置，系统自己留了一条（宽 382 / 594 / 867，或者 669×869），不能加。
    // 669×869 也可能是视口短了的新图标，按上一次见到的算；从来没见过，就看 100vh 是不是整块屏那么高。
    // 宽度不能用 innerWidth：双指放大时它会变小，正好经过 594 和 382
    var strip = null;
    try { strip = localStorage.getItem(KEY); } catch (e) { /* 读不到就只记在内存里 */ }
    function fills() {
      var width = root.clientWidth;
      var seen = null;
      if (/^(382|594|867)$/.test(width)) seen = 'yes';
      if (/^(466|678|951)$/.test(width) || (width === 669 && innerHeight > 900)) seen = 'no';
      if (seen && seen !== strip) {
        strip = seen;
        try { localStorage.setItem(KEY, seen); } catch (e) { /* 同上 */ }
      }
      return strip ? strip === 'no' : width !== 669 || fullHeight() > 900;
    }
    /** 100vh 有多高。视口被改短时 innerHeight 跟着变，它不变 */
    function fullHeight() {
      var el = document.createElement('div');
      el.style.cssText = 'position:absolute;height:100vh;visibility:hidden';
      root.appendChild(el);
      var height = el.offsetHeight;
      el.remove();
      return height;
    }
    function mark() {
      var filling = fills();
      root.classList.toggle('duo-app', filling);
      return filling;
    }

    function probe(edge) {
      var el = document.createElement('div');
      el.setAttribute('aria-hidden', 'true');
      el.style.cssText =
        'position:fixed;left:0;width:0;height:0;visibility:hidden;pointer-events:none;' + edge + ':0';
      document.body.appendChild(el);
      return el;
    }

    var misses = 0;
    var refused = false;

    /** 返回 false：这一次发现页面不在屏幕顶（已经拉过了） */
    function align() {
      var filling = mark();
      // 双指放大时 scrollBy 挪的是放大后看到的那一块，页面本身不动，会一直挪到底。缩回来再对齐
      if (window.visualViewport && visualViewport.scale > 1.01) return true;
      // 画廊的公开页是整页滚动的，不能动它的位置
      var own = filling && !root.classList.contains('scrollable-page');
      // 键盘开着时系统自己会挪页面，等它收起来
      var keyboard = window.visualViewport && innerHeight - visualViewport.height > 100;
      var aligned = true;
      if (own && !touching && !keyboard && !refused) {
        // 根元素的下边比屏幕的下边低多少，就是整页被往下推了多少。正常时是 0
        var pushed = root.getBoundingClientRect().bottom - bottom.getBoundingClientRect().bottom;
        if (Math.abs(pushed) > 0.5) {
          aligned = false;
          window.scrollBy({ top: pushed, behavior: 'instant' });
        }
      }
      // fixed 元素的 top: 0 认的是短了的视口，不是屏幕顶，差多少告诉样式
      var shift = own ? top.getBoundingClientRect().top - root.getBoundingClientRect().top : 0;
      root.style.setProperty('--fixed-shift', (shift > 1 ? shift : 0) + 'px');
      return aligned;
    }

    // 旋转、展开、切回来以后，系统会分几次改尺寸和位置，最后一次没有事件，所以过一会儿再看几次。
    // 每次都没拉住，说明系统不让动：页面改成跟短了的视口一样高，上面空一条，但底下的输入框和按钮都还在
    var timers = [];
    function check() {
      misses = align() ? 0 : misses + 1;
      if (misses < 3) return;
      refused = true;
      root.style.setProperty('--screen-height', '100dvh');
      align();
    }
    function later(delays) {
      timers.forEach(clearTimeout);
      misses = 0;
      timers = delays.map(function (ms) { return setTimeout(check, ms); });
    }
    function settle() {
      align();
      later([100, 400, 1000]);
    }
    function restart() {
      refused = false;
      root.style.removeProperty('--screen-height');
      settle();
    }

    mark();
    document.addEventListener('DOMContentLoaded', function () {
      mark();
      top = probe('top');
      bottom = probe('bottom');
      // 刚打开时等系统先把视口补到整块屏，那时本来就不用挪
      later([400, 1000, 1500]);
      ['resize', 'orientationchange'].forEach(function (type) {
        window.addEventListener(type, restart);
      });
      // 每次打开都有 pageshow，只有从缓存里回来的那种才算切回来
      window.addEventListener('pageshow', function (e) { if (e.persisted) restart(); });
      document.addEventListener('visibilitychange', function () {
        // 手指按着的东西如果中途没了，touchend 到不了这里
        touching = false;
        restart();
      });
      document.addEventListener('focusout', settle);
      window.addEventListener('scroll', align, { passive: true });
      if (window.visualViewport) visualViewport.addEventListener('resize', settle);
      document.addEventListener('touchstart', function () { touching = true; }, { passive: true });
      ['touchend', 'touchcancel'].forEach(function (type) {
        document.addEventListener(type, function (e) {
          touching = e.touches.length > 0;
          if (!touching) settle();
        }, { passive: true });
      });
    }, { once: true });
  }
})();
