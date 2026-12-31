import { useState, useMemo, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthContext } from '@/contexts/useAuthContext';
import { useThemeContext } from '@/contexts/useThemeContext';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { NetworkIndicator } from '@/components/ui/NetworkIndicator';
import { MessageSquare, Sun, Moon, Home, Package, MessageCircle, Settings, Eye } from 'lucide-react';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import ChatSidebar from './ChatSidebar';
import { useProfile } from '@/hooks/queries/useProfile';
import { useAutoHideNav } from '@/hooks/useAutoHideNav';
import { useMainScrollRestoration } from '@/hooks/useMainScrollRestoration';
import { prefersReducedMotion } from '@/lib/prefersReducedMotion';

/** 手机底部导航。`end` 的那一项只在完全匹配时算当前页 */
const MOBILE_TABS = [
  { to: '/', label: 'home', icon: Home, end: true },
  { to: '/artworks', label: 'artworks', icon: Package },
  { to: '/visualize', label: 'visualize', icon: Eye },
  { to: '/settings', label: 'settings', icon: Settings },
  { to: '/chat', label: 'chat', icon: MessageCircle },
];

// 页面宽度配置
type PageWidthConfig = {
  maxWidth: string;  // Tailwind max-w 类
  centered: boolean; // 是否居中
};

const PAGE_WIDTH_CONFIG: Record<string, PageWidthConfig> = {
  // 仪表盘：统计卡片网格需要较宽空间
  '/': { maxWidth: 'max-w-6xl', centered: true },
  // 列表页：需要展示较多信息
  '/artworks': { maxWidth: 'max-w-5xl', centered: true },
  '/editions': { maxWidth: 'max-w-5xl', centered: true },
  // 详情页：聚焦内容展示
  '/artworks/': { maxWidth: 'max-w-4xl', centered: true },  // 匹配 /artworks/:id
  '/editions/': { maxWidth: 'max-w-4xl', centered: true },  // 匹配 /editions/:id
  // 设置和位置：表单类页面
  '/settings': { maxWidth: 'max-w-3xl', centered: true },
  '/locations': { maxWidth: 'max-w-4xl', centered: true },
  '/links': { maxWidth: 'max-w-4xl', centered: true },
  // 导入页面
  '/import': { maxWidth: 'max-w-4xl', centered: true },
  // 回收站
  '/trash': { maxWidth: 'max-w-4xl', centered: true },
  // 对话页面：特殊处理，需要全高度
  '/chat': { maxWidth: 'max-w-4xl', centered: true },
  // 可视化：地层 / 终端等视图需要宽幅
  '/visualize': { maxWidth: 'max-w-7xl', centered: true },
};

// 获取页面宽度配置
function getPageWidthConfig(pathname: string): PageWidthConfig {
  // 精确匹配
  if (PAGE_WIDTH_CONFIG[pathname]) {
    return PAGE_WIDTH_CONFIG[pathname];
  }
  // 前缀匹配（用于详情页）
  for (const [pattern, config] of Object.entries(PAGE_WIDTH_CONFIG)) {
    if (pattern.endsWith('/') && pathname.startsWith(pattern)) {
      return config;
    }
  }
  // 默认配置
  return { maxWidth: 'max-w-5xl', centered: true };
}

export default function Layout() {
  const { t } = useTranslation('nav');
  const { user, signOut } = useAuthContext();
  const { resolvedTheme, toggleTheme } = useThemeContext();
  const { artistName } = useProfile();
  const location = useLocation();
  const [chatSidebarOpen, setChatSidebarOpen] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  useMainScrollRestoration(mainRef);
  useAutoHideNav(mainRef, shellRef);

  const handleSignOut = async () => {
    await signOut();
  };

  // 已经在这一页：先回到顶部，已经在顶部了才照常导航
  const handleTabClick = (e: React.MouseEvent, to: string) => {
    const main = mainRef.current;
    if (location.pathname !== to || !main || main.scrollTop <= 0) return;
    e.preventDefault();
    main.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  const isChatPage = location.pathname === '/chat';
  // 在对话页面隐藏侧边栏（避免重复）
  const showChatSidebar = !isChatPage;

  // 获取当前页面的宽度配置
  const pageWidthConfig = useMemo(
    () => getPageWidthConfig(location.pathname),
    [location.pathname]
  );

  return (
    <div ref={shellRef} className="h-[var(--screen-height)] bg-background flex flex-col overflow-hidden pl-[var(--safe-area-left)] pr-[var(--safe-area-right)]">
      {/* 网络状态指示器 */}
      <NetworkIndicator />

      {/* 桌面端顶部导航 (iPad 横屏 + 桌面) */}
      <header className="hidden lg:flex items-center justify-between px-6 py-4 border-b border-border">
        <div className="flex items-center gap-3 xl:gap-5 2xl:gap-8">
          <h1 className="text-xl font-bold tracking-tight">{t('appTitle', { artistName })}</h1>
          <nav className="flex gap-2.5 xl:gap-4 2xl:gap-6">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `nav-link ${isActive ? 'text-foreground active' : 'text-muted-foreground'}`
              }
            >
              {t('home')}
            </NavLink>
            <NavLink
              to="/artworks"
              className={({ isActive }) =>
                `nav-link ${isActive ? 'text-foreground active' : 'text-muted-foreground'}`
              }
            >
              {t('artworks')}
            </NavLink>
            <NavLink
              to="/editions"
              className={({ isActive }) =>
                `nav-link ${isActive ? 'text-foreground active' : 'text-muted-foreground'}`
              }
            >
              {t('editions')}
            </NavLink>
            <NavLink
              to="/locations"
              className={({ isActive }) =>
                `nav-link ${isActive ? 'text-foreground active' : 'text-muted-foreground'}`
              }
            >
              {t('locations')}
            </NavLink>
            <NavLink
              to="/visualize"
              className={({ isActive }) =>
                `nav-link ${isActive ? 'text-foreground active' : 'text-muted-foreground'}`
              }
            >
              {t('visualize')}
            </NavLink>
            <NavLink
              to="/links"
              className={({ isActive }) =>
                `nav-link ${isActive ? 'text-foreground active' : 'text-muted-foreground'}`
              }
            >
              {t('links')}
            </NavLink>
            <NavLink
              to="/import"
              className={({ isActive }) =>
                `nav-link ${isActive ? 'text-foreground active' : 'text-muted-foreground'}`
              }
            >
              {t('import')}
            </NavLink>
            <NavLink
              to="/trash"
              className={({ isActive }) =>
                `nav-link ${isActive ? 'text-foreground active' : 'text-muted-foreground'}`
              }
            >
              {t('trash')}
            </NavLink>
            <NavLink
              to="/settings"
              className={({ isActive }) =>
                `nav-link ${isActive ? 'text-foreground active' : 'text-muted-foreground'}`
              }
            >
              {t('settings')}
            </NavLink>
          </nav>
        </div>
        {/* 英文界面的导航最长，iPad 横屏（1024 到 1279）放不下，这一组让位：对话只留图标，不放头像，间距收紧。
            再宽一点先不放邮箱，再先截短它。退出按钮不能被挤出屏幕 */}
        <div className="flex items-center gap-2 pl-3 xl:gap-3 2xl:gap-4 min-w-0">
          {/* 桌面端对话按钮：切换侧边栏 */}
          <Button
            variant={chatSidebarOpen ? 'default' : 'secondary'}
            size="small"
            className="shrink-0"
            onClick={() => setChatSidebarOpen(!chatSidebarOpen)}
          >
            <MessageSquare />
            <span className="max-xl:sr-only text-xs uppercase tracking-wider font-medium">{t('chat')}</span>
          </Button>
          {/* 语言切换 */}
          <LanguageSwitcher />
          {/* 主题切换 */}
          <IconButton
            variant="ghost"
            size="sm"
            label={resolvedTheme === 'dark' ? t('switchToLight') : t('switchToDark')}
            onClick={toggleTheme}
          >
            {resolvedTheme === 'dark' ? <Sun /> : <Moon />}
          </IconButton>
          {/* 用户信息和登出 */}
          <div className="flex items-center gap-2 xl:gap-3 min-w-0">
            {user?.user_metadata?.avatar_url && (
              <img
                src={user.user_metadata.avatar_url}
                alt="Avatar"
                className="w-8 h-8 rounded-full shrink-0 max-xl:hidden"
                referrerPolicy="no-referrer"
              />
            )}
            <span className="text-sm text-muted-foreground hidden min-[1366px]:block min-w-0 truncate">
              {user?.email}
            </span>
            <Button
              variant="ghost"
              size="mini"
              onClick={handleSignOut}
              className="shrink-0 text-xs uppercase tracking-wider"
            >
              {t('signOut')}
            </Button>
          </div>
        </div>
      </header>

      {/* 主内容区 + 侧边栏 */}
      <div className="flex-1 flex overflow-hidden">
        {/* 主内容区 */}
        <main ref={mainRef} className="flex-1 overflow-y-auto overflow-x-hidden pb-[var(--spacing-nav-bottom)] max-lg:scroll-pb-[var(--spacing-nav-bottom)] lg:pb-0 relative">
          {/* 只有这一个子元素：useMainScrollRestoration 靠它的高度变化判断内容长好了没有 */}
          <div>
            {/* 移动端顶部工具栏 (iPhone + iPad 竖屏)。放在滚动区里，往下滑就跟内容一起走 */}
            {!isChatPage && (
              <header data-app-bar className="lg:hidden relative z-30 bg-background flex items-center justify-between clock-row h-[var(--spacing-header-mobile)] scroll-mb-[var(--spacing-sticky-top)] shrink-0 border-b border-border">
                <h1 className="text-lg font-bold tracking-tight">{t('appTitle', { artistName })}</h1>
                <div className="flex items-center gap-2">
                  <LanguageSwitcher />
                  <IconButton
                    variant="ghost"
                    size="sm"
                    label={resolvedTheme === 'dark' ? t('switchToLight') : t('switchToDark')}
                    onClick={toggleTheme}
                  >
                    {resolvedTheme === 'dark' ? <Sun /> : <Moon />}
                  </IconButton>
                </div>
              </header>
            )}
            <div className={`${pageWidthConfig.maxWidth} ${pageWidthConfig.centered ? 'mx-auto' : ''}`}>
              <Outlet />
            </div>
          </div>
        </main>

        {/* 桌面端侧边对话面板 */}
        {showChatSidebar && (
          <ChatSidebar
            isOpen={chatSidebarOpen}
            onToggle={() => setChatSidebarOpen(!chatSidebarOpen)}
          />
        )}
      </div>

      {/* 移动端底部导航 (iPhone + iPad 竖屏)。往下滑时收起，见 useAutoHideNav。
          底色跟页面一样：iPhone Duo 外屏右边有一栏归系统管，系统用页面背景色填它，
          导航换个底色就会在那一栏前面断开 */}
      <nav
        data-nav-bar
        className="lg:hidden fixed bottom-0 left-0 right-0 bg-background border-t border-border flex pt-2 pb-[var(--spacing-nav-inset)] short:pt-0 pl-[var(--safe-area-left)] pr-[var(--safe-area-right)] z-40 transition-transform duration-200 motion-reduce:transition-none nav-hidden:translate-y-full"
      >
        {MOBILE_TABS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={(e) => handleTabClick(e, to)}
            className={({ isActive }) =>
              `flex-1 min-w-0 flex flex-col short:flex-row items-center justify-center short:gap-2 py-2 short:py-0 short:min-h-11 ${isActive ? 'text-foreground' : 'text-muted-foreground'}`
            }
          >
            {({ isActive }) => (
              <>
                <Icon className="w-5 h-5" fill={isActive ? 'currentColor' : 'none'} />
                <span className="text-[11px] leading-4 mt-1 short:mt-0 uppercase tracking-wide">{t(label)}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
