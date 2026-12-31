# aaajiao Inventory System - 风格指南

本文档定义了系统的视觉设计语言和 UI 规范。

---

## 设计方向

**Brutalist Minimalism（粗野极简主义）**

考虑到 aaajiao 是数字艺术家，采用冷静、理性的设计风格：
- 原始、诚实的界面元素
- 强烈的排版层次
- 高对比 + 克制的强调色
- 功能优先的极简美学

---

## 色彩系统

### 设计原则

**护眼 × Brutalist 美学**：
- 微调的离白/离黑 - 降低刺激但保持清晰
- 适度对比度 - WCAG AA 标准 (4.5:1)
- 低饱和状态色 - 信息传达但不刺眼
- 冷色调基底 - 数字感、理性

### CSS 变量

所有颜色使用 OKLCH 色彩空间定义，位于 `src/index.css`：

```css
:root {
  /* 背景系统：柔和灰白，保持冷色调 */
  --background: oklch(0.85 0.012 265);
  --foreground: oklch(0.20 0.005 265);

  /* 卡片：比背景稍亮，保持层次 */
  --card: oklch(0.88 0.009 265);
  --card-foreground: oklch(0.20 0.005 265);

  /* 主要操作 */
  --primary: oklch(0.25 0.005 265);
  --primary-foreground: oklch(0.97 0.002 265);

  /* 静音/辅助文字 */
  --muted-foreground: oklch(0.40 0.005 265);

  /* 强调色 - 电子蓝（克制使用） */
  --accent-blue: oklch(0.55 0.15 250);
}

.dark {
  /* 深灰而非纯黑，减少眩光 */
  --background: oklch(0.16 0.005 265);
  --foreground: oklch(0.88 0.005 265);
}
```

### 状态色

版本状态使用低饱和度的语义色：

| 状态 | CSS 变量 | 用途 |
|------|----------|------|
| `--status-available` | `oklch(0.52 0.12 145)` | 在库 (柔和绿) |
| `--status-consigned` | `oklch(0.60 0.12 85)` | 外借中 (柔和金) |
| `--status-museum` | `oklch(0.52 0.12 310)` | 展览中 (柔和紫) |
| `--status-sold` | `oklch(0.52 0.14 25)` | 已售 (柔和红) |
| `--status-transit` | `oklch(0.52 0.12 250)` | 运输中 (柔和蓝) |
| `--status-inactive` | `oklch(0.55 0.02 265)` | 遗失/损坏 (中性灰) |
| `--status-production` | `oklch(0.52 0.12 290)` | 制作中 (柔和紫) |

---

## 图标系统

### Lucide React

所有图标使用 [Lucide React](https://lucide.dev/)，不使用 emoji。

**常用图标映射**：

| 用途 | 图标组件 |
|------|----------|
| 删除 | `<Trash2 />` |
| 关闭 | `<X />` |
| 编辑 | `<Pencil />` |
| 确认 | `<Check />` |
| 加载 | `<Loader2 />` (带 `animate-spin`) |
| 对话 | `<MessageSquare />` |
| 提示 | `<Lightbulb />` |
| 警告 | `<AlertTriangle />` |
| 图片占位 | `<Image />` |

**位置类型图标**：

| 类型 | 图标 |
|------|------|
| studio | `<Home />` |
| gallery | `<Image />` |
| museum | `<Building2 />` |
| other | `<MapPin />` |

### 图标尺寸规范

```tsx
// 小图标 (按钮内、状态指示)
<Icon className="w-4 h-4" />

// 标准图标 (导航、列表项)
<Icon className="w-5 h-5" />

// 大图标 (空状态、引导)
<Icon className="w-12 h-12" />
```

---

## 状态指示器

使用 `StatusIndicator` 组件替代 emoji 状态指示：

```tsx
import { StatusIndicator, getStatusLabel } from '@/components/ui/StatusIndicator';

// 基础用法
<StatusIndicator status="in_studio" />

// 带尺寸
<StatusIndicator status="sold" size="lg" />

// 获取状态文本
getStatusLabel('at_gallery') // → "外借中"
```

**尺寸选项**：
- `sm`: 8px 圆点
- `md`: 10px 圆点 (默认)
- `lg`: 12px 圆点，带文字标签

**活跃状态脉冲**：
`in_production`、`at_gallery`、`at_museum`、`in_transit` 状态显示脉冲动画。

---

## 布局系统

### 统一页面宽度

页面宽度在 `Layout.tsx` 中统一管理：

| 页面类型 | 最大宽度 | 用途 |
|----------|----------|------|
| Dashboard | `max-w-6xl` | 统计卡片网格 |
| 列表页 | `max-w-5xl` | 作品/版本列表 |
| 详情页 | `max-w-4xl` | 聚焦内容展示 |
| 表单页 | `max-w-3xl` | 设置等简单表单 |

### 响应式断点

采用 **双层响应式系统**，以 `lg` (1024px) 为核心断点：

| 设备 | 宽度 | 导航模式 | UI 特点 |
|------|------|----------|---------|
| iPhone 竖屏、Duo 外屏竖屏 | < 560px | 移动端 | 底部标签栏，内容卡片竖向布局 |
| iPhone 横屏、Duo 展开和横屏 | 594–951px | 移动端 | 底部标签栏，内容卡片水平布局 |
| iPad mini 竖屏 | 744px | 移动端 | 底部标签栏，内容卡片水平布局 |
| iPad 竖屏 | 820px | 移动端 | 底部标签栏，内容卡片水平布局 |
| iPad 横屏 | ≥ 1024px | 桌面端 | 顶部导航 + Chat 侧边栏 |
| Desktop | ≥ 1024px | 桌面端 | 同 iPad 横屏 |

**关键断点**：
- `min-[560px]` - 内容卡片（图片+信息）水平布局分界（`src/components/ui/ArtworkImage.tsx`）
- `lg` (1024px) - 移动端/桌面端导航分界
- `xl` (1280px) - 大屏排版增强

**断点使用规范**：

| 断点 | 用途 | 示例 |
|------|------|------|
| 默认 (无前缀) | 移动端基础样式 | `flex-1`, `fixed` |
| `min-[560px]:` | 内容卡片水平布局（横放的手机、Duo 展开、iPad） | `min-[560px]:flex-row` |
| `lg:` | 桌面端布局切换 | `lg:static`, `lg:flex-none` |
| `xl:` | 大屏排版优化 | `xl:text-lg`, `xl:gap-8` |

> **重要规则**：
> - 移动端/桌面端**导航**切换**必须使用 `lg:`** 断点
> - 内容卡片（图片+信息并排）用 `ImageCard` + `ArtworkImage`，不要自己再写一份。作品图**不裁切**：高度按图自己的比例，再用 `--spacing-picture-room` 封顶，横屏竖屏都是一打开就看得到整张。裁成方块（`object-cover`）只用于列表里的小缩略图
> - 横屏和竖屏都要看：iPhone（402×812、874×402）、Duo 内外屏、iPad mini（744×1133、1133×744）、iPad（820×1180、1180×820）。侧边有刘海的横屏，贴边的元素要加 `--safe-area-left/right`
> - 电脑版顶栏在 1024–1279px（iPad 横屏）要放得下**英文**的九项导航，改导航或右边那组按钮后在 1024px 看一眼退出按钮还在不在屏幕里
> - **禁止使用 `md:`** 用于固定定位元素、底部操作栏、导航相关布局
>
> 原因：Layout 组件使用 `lg:hidden` 控制底部导航可见性。iPad mini 竖屏（744px）需要水平布局显示图片信息，但仍使用移动端导航。

### 移动端导航 (< 1024px)

**顶部工具栏** (`lg:hidden`)：
- 左侧：App 标题
- 右侧：语言切换、主题切换

**底部标签栏** (`lg:hidden`)：
- 首页 (`/`) - Home 图标
- 作品 (`/artworks`) - Package 图标
- 设置 (`/settings`) - Settings 图标
- 对话 (`/chat`) - MessageCircle 图标

活跃标签使用填充图标以提供视觉反馈。

### 桌面端导航 (≥ 1024px)

**顶部导航栏** (`hidden lg:flex`)：
- 8 个链接：首页、作品、版本、位置、链接、导入、回收站、设置
- 右侧：Chat 切换、语言、主题、用户信息、登出

**Chat 侧边栏**：
- 可折叠的右侧面板
- 通过顶部 Chat 按钮切换

### Dashboard 快捷操作

响应式网格布局：
- 移动端：2×2 网格（4 项：作品、版本、位置、链接）
- 桌面端：1×5 网格（5 项：+ 对话）

对话入口在移动端隐藏 (`hidden lg:flex`)，因为底部标签栏已包含。

### 触摸目标（Apple HIG 规范）

遵循 Apple Human Interface Guidelines，所有可交互元素的触控目标最小为 **44×44pt**：

| 设备 | 最小尺寸 | 说明 |
|------|---------|------|
| 移动端 (< lg) | 44px | iOS/Android 标准触控目标 |
| 桌面端 (≥ lg) | 36px | 鼠标交互可缩小 |

按钮组件已内置响应式尺寸切换，无需手动设置。

### 排版工具类

项目在 `index.css` 的 `@theme` 中定义了自定义排版工具类，实现**一处定义、全局生效**：

| 工具类 | 用途 | base | xl (1280px+) |
|--------|------|------|--------------|
| `text-page-title` | 页面主标题 | 28px | 40px |
| `text-section-title` | 分区标题 | 18px | 26px |
| `.nav-link` | 导航链接（CSS类） | 14px | 15px (xl:) / 18px (2xl:) |

**使用示例**：

```tsx
// 页面标题
<h1 className="text-page-title mb-6 xl:mb-8">作品</h1>

// 分区标题
<h2 className="text-section-title uppercase text-muted-foreground mb-4 xl:mb-5">
  快捷操作
</h2>
```

**注意**：
- 导航链接 `.nav-link` 已内置响应式，无需额外处理
- 快捷操作图标使用 `w-6 h-6 xl:w-7 xl:h-7` 响应式尺寸
- 如需调整全局排版尺寸，只需修改 `index.css` 中的 CSS 变量

**iPad 横屏适配**：
- iPad Pro 12.9" 横屏视口为 1366px，触发 `xl:` 断点
- 导航使用较小字体（15px）和紧凑间距，确保 8 个英文导航项不溢出
- 桌面端（1536px+）恢复正常字体（18px）和间距

---

## 动效

### 入场动画

```css
@keyframes fadeInUp {
  from { opacity: 0; transform: translateY(12px); }
  to { opacity: 1; transform: translateY(0); }
}

.animate-enter {
  animation: fadeInUp 0.4s ease-out forwards;
}
```

### 悬停效果

仅桌面端启用：

```css
@media (hover: hover) {
  .card-interactive:hover {
    transform: translateY(-2px);
    box-shadow: 0 8px 24px oklch(0 0 0 / 0.08);
  }
}
```

### 状态脉冲

```css
@keyframes pulse-ring {
  0% { box-shadow: 0 0 0 0 currentColor; }
  100% { box-shadow: 0 0 0 6px transparent; }
}
```

---

## 组件规范

### 卡片

```tsx
<div className="bg-card border border-border rounded-xl p-6">
  {/* 内容 */}
</div>
```

### 按钮系统

使用 `Button` 和 `IconButton` 组件，符合 Apple HIG 44pt 触控目标规范。

#### Button 组件

```tsx
import { Button } from '@/components/ui/button';

// 主要按钮（默认）
<Button>保存</Button>
<Button variant="primary">确认</Button>

// 次要按钮
<Button variant="secondary">取消</Button>
<Button variant="outline">编辑</Button>
<Button variant="ghost">更多</Button>

// 危险按钮
<Button variant="destructive">删除</Button>
<Button variant="destructive-outline">移除</Button>

// 链接样式
<Button variant="link">查看详情</Button>
```

#### 按钮尺寸

| 尺寸 | 移动端高度 | 桌面端高度 | 使用场景 |
|------|-----------|-----------|---------|
| `mini` | 28px | 24px | 内联标签、密集列表 |
| `small` / `sm` | 36px | 32px | 次要操作、工具栏 |
| `medium` / `default` | **44px** | **36px** | 默认，大部分按钮 |
| `large` / `lg` | 52px | 44px | 主要 CTA |

```tsx
<Button size="small">次要操作</Button>
<Button size="large">立即开始</Button>
```

#### IconButton 组件

图标按钮必须提供 `label` 属性以保证无障碍：

```tsx
import { IconButton } from '@/components/ui/icon-button';
import { Trash2, Pencil, X } from 'lucide-react';

<IconButton label="删除" variant="ghost" size="sm">
  <Trash2 />
</IconButton>

<IconButton label="编辑" variant="outline">
  <Pencil />
</IconButton>

<IconButton label="关闭" size="lg">
  <X />
</IconButton>
```

| 尺寸 | 移动端 | 桌面端 | 图标大小 |
|------|-------|-------|---------|
| `mini` | 32px | 28px | 14px |
| `sm` | 40px | 36px | 16px |
| `default` | **44px** | **40px** | 18px |
| `lg` | 52px | 44px | 20px |

#### 按钮位置规范

遵循 Apple HIG 按钮位置约定：
- **Cancel / 次要操作**: 左侧 (leading edge)
- **Primary / 危险操作**: 右侧 (trailing edge)

```tsx
<div className="flex gap-3 justify-end">
  <Button variant="outline">取消</Button>
  <Button>确认</Button>
</div>
```

#### 按钮宽度规范

遵循 Apple HIG "Avoid full-width buttons" 原则，在不同设备上使用响应式宽度：

| 场景 | 移动端 (< md) | 桌面端/iPad (≥ md) |
|------|--------------|-------------------|
| 底部操作栏 | `flex-1` 全宽 | `flex-none` 紧凑靠右 |
| 对话框按钮 | `flex-1` 等宽 | `flex-1` 等宽（可保持） |
| 表单提交 | 自适应 | 自适应 + `justify-end` |

**底部操作栏标准实现**：

使用 CSS 变量自动适配 iOS safe-area-inset（Home Indicator 区域）：

```tsx
{/* 页面容器需要足够的底部 padding */}
{/* 手机左右留 16px，和顶栏的应用名对齐；电脑 24px。标题行加 clock-title，见「iPhone Duo 全屏」 */}
<div className="p-4 lg:p-6 pb-[var(--spacing-page-bottom)] lg:pb-6">
  {/* 页面内容 */}
</div>

{/* 底部操作栏：手机和平板竖屏固定在导航上面，横放的手机和电脑跟在页面最后 */}
<PageActions>
  <Button variant="secondary" className="flex-1 lg:flex-none">
    次要操作
  </Button>
  <Button className="flex-1 lg:flex-none">
    主要操作
  </Button>
</PageActions>
```

> 用 `src/components/ui/PageActions.tsx`，不要自己写。横放的手机（高度 ≤ 500px，变体 `flat:`）上它不固定：固定的两条栏会盖住半张图。 按钮在页面最后时，点了以后换掉上面内容的（作品的「编辑」），要自己把新内容的开头滚回屏幕里。
>
> **重要**：底部操作栏必须使用 `lg:` (1024px) 断点，以与 Layout 组件的移动端/桌面端分界保持一致。禁止使用 `md:` (768px) 断点，否则会导致 iPad 竖屏（768-1023px）下的布局问题。

**CSS 变量说明**（定义在 `src/index.css` 的 `@theme inline` 中）：
| 变量 | 计算公式 | 说明 |
|------|---------|------|
| `--spacing-nav-height` | `4.0625rem` (65px)；矮横屏 45px | 底部导航栏内容高度（不含底部留白） |
| `--spacing-nav-inset` | `max(0.5rem, safe-area)`；矮横屏只留 safe-area | 导航栏底部留白 |
| `--spacing-nav-bottom` | `nav-height + nav-inset` | 导航栏总高度（含 safe-area） |
| `--spacing-page-actions` | 77px；矮横屏 61px；横放的手机 0 | 页面操作栏的高度 |
| `--spacing-page-bottom` | `nav-bottom + 5rem`；横放的手机 `+ 1rem` | 页面底部内边距 |
| `--spacing-picture-room` | 屏幕减去上下各栏 | 作品图的最大高度：刚打开、不滚动就看得到整张 |

**移动端布局层级**（从下到上）：
| 层级 | 元素 | 高度 | z-index |
|------|------|------|---------|
| 1 | Safe Area (Home Indicator) | 0-34px | - |
| 2 | 全局底部导航 | 65px（矮横屏 45px） | z-40 |
| 3 | 页面操作栏 | ~76px | z-30 |
| 4 | 页面内容 | - | - |

对话框的遮罩是 z-50，**必须盖住上面两层**。导航也是 z-50 的话，它在 DOM 里排在后面，会压在对话框上：外屏只有 678px 高，长对话框的保存按钮正好被挡住（2026-12 修）。

页面内容使用 `pb-[var(--spacing-page-bottom)]` 自动计算：导航栏 + safe-area + 操作栏高度

### 手机上的上下导航（往下滑收起）

小屏上顶栏、底部导航和页面操作栏加起来能占掉三成高度，所以 < 1024px 时：

| 元素 | 往下滑 | 怎么回来 |
|------|--------|----------|
| 顶栏（应用名、语言、明暗） | 在 `<main>` 里，跟内容一起滚走 | 回到页面顶部。对话页没有顶栏 |
| 底部导航、页面操作栏 | 滑过 24px 收起 | 往上滑 12px、快到底、换页、转屏、内容变短，或键盘焦点进到里面 |

- 逻辑在 `src/hooks/useAutoHideNav.ts`，状态是 Layout 根节点上的 `data-nav="hidden"`，**不进 React state**，收放时页面不重新渲染。样式写 Tailwind 变体 `nav-hidden:`（`src/index.css`，只在 < 1024px 生效）。
- 新的贴底元素要跟着收：加 `data-nav-bar` 和 `nav-hidden:translate-y-[calc(100%+var(--spacing-nav-bottom))]`，参考 `ArtworkDetail.tsx` 的操作栏。
- **收起只认手指和滚轮带来的滚动**。返回时恢复位置、选中后把元素滚出来、内容变高都是程序滚动，不能让导航自己跳走。
- **放回来不挑来源**。筛选后只剩几条、退出编辑后页面变短时，页面可能再也滚不动；这时导航还收着，就没有办法把它叫回来了。
- `<main>` 的底部 padding 不随收放变化，否则内容会跳。
- 点底部导航里的当前页：没在顶部时先回到顶部，已经在顶部才照常导航。
- 吸顶的选项卡（可视化）切换时，`navigate` 带上 `BELOW_APP_BAR`：新内容停在顶栏下面。回到最顶上的话选项卡会往下掉一个顶栏的高度，连点第二下就点到语言和明暗按钮了。
- 底部导航和页面操作栏用页面底色 `bg-background`，不用 `bg-card`。
- 五个标签 `flex-1` 等距，字号 11px。
- 触屏上按钮、选项卡、导航不能被长按选中文字（`src/index.css` 的 `@media (pointer: coarse)`）；终端页的行、作品信息这类内容仍然可以选。
- 手机上 `<main>` 必须只有一个子元素：`useMainScrollRestoration` 靠它的高度变化判断内容长好了没有。

### iPhone Duo 全屏

默认设置下，主屏幕 app 在 Duo 外屏右边让出 84pt、展开竖放顶上让出 82pt 给系统。`public/duo-fullscreen.js` 在 Duo 上换成透明状态栏、四边 `viewport-fit`、`display: fullscreen` 的 manifest，页面就铺满整块屏，时间和电量浮在角上（真机 iOS 27.3.1，2026-12-31）：

| 姿态 | 页面 | inset | 时间块 |
|------|------|-------|--------|
| 外屏竖放 | 466×678 | 右 84、下 34 | 竖的，右上角，x 391 起、y 20 到 166 |
| 展开竖放 | 669×951 | 上 82、下 34 | 横的，右上角，x 540 起、y 20 到 75 |
| 展开横放 | 951×669 | 右 84、下 34 | 竖的，右上角，x 876 起、y 20 到 105；有定位箭头时 y 13 到 115 |

- 状态栏样式和 manifest，iOS 只在「添加到主屏幕」那一刻读，已经装过的要重新添加：先在 Safari 里打开网站，等它自己刷新过一次（或者关掉标签页再打开），确认是新版；再删掉旧图标，重新添加。Safari 里还是旧版缓存时添加，得到的仍是旧布局。删图标会退出登录，也会清掉存在本机的对话记录、主题和模型选择。
- 脚本给 `<html>` 加上 `duo-fullscreen` 类，下面的样式都只认它（`modal-pad` 除外，普通 iPhone 的刘海和 Home 条它也要让开）。其他设备没有这个类，布局不变。
- **视口会比屏幕短 82px**（一个状态栏的高度），有两种情况，都要靠 `html, body` 写成整块屏高（`--root-height`）：
  - 刚打开：`100vh` 是 951，视口是 869，系统看到根元素更高就补上（真机确认）。
  - 展开着切到别的 app 再回来（发一张截图就会）：视口一直短到合上为止，刷新也没用（WebKit bug 313800）。这时 `100dvh` 是 869 或 587，inset 的上边报成 0，整页可以上下动 82px，停在下面时屏幕上面空出一条，停在上面时标题行被时间块压住（真机截图 IMG_8059 到 8061）。
- 所以**整页的高度写 `var(--screen-height)`，不要写 `100dvh` / `h-dvh`**（其他设备上它就是 `100dvh`）。被推下去的那一截由 `public/duo-fullscreen.js` 的 `fillScreen` 拉回来；系统不让动时退回短的页面；手指按着、键盘开着、双指放大时不动。对话框的 `max-h-[85dvh]` 不用改，只是矮一点。
- 视口短的时候，`fixed` 元素的 `top: 0` 在屏幕顶下面 82px，差多少写在 `--fixed-shift`。`modal-pad` 和 Toaster 已经减掉了；新的贴顶 fixed 元素也要减。
- **不要**给普通 iPhone 开：默认状态栏下 `100vh` 比页面高一截（WebKit bug 316008）。
- 让开时间块的变量是 `--clock-*` 和 `--safe-area-top`，由 `env(safe-area-inset-*)` 算出来，其他设备上 `--clock-*` 全是 0，不用写断点。
- **不要在组件里直接写 `env(safe-area-inset-*)`**，用 `--safe-area-*` / `--clock-*`。展开竖放切回来以后上边的 inset 报成 0（应为 82），按钮就被挡住。`src/index.css` 按页面的宽（铺满时只有 466、669、678、951）补上，只写在变量里。**不要按高度判断**：切回来以后高度是短的。
- 主屏幕 app 铺满整块屏时 `<html>` 另有 `duo-app` 类（`navigator.standalone`，并且不是更新以前添加的旧图标）；`--screen-height` 和上一条的补值认它。旧图标和视口短了的新图标都是 669×869，按上一次见到的宽度分（记在 localStorage 的 `duo-reserved-strip`），没见过就看 `100vh` 是不是 951。不用 `display-mode` 媒体查询：真机上 `fullscreen` 不匹配。
- 内容铺满整宽，只有页面开头这一段让开：

| 工具类 | 用在哪 |
|--------|--------|
| `clock-row` | 贴着屏幕顶的一整行（顶栏、吸顶的选项卡、批量操作栏），替代 `px-4` |
| `clock-title` | 页面的标题行。留到时间块下沿，后面的内容用整宽 |
| `clock-view` | 可视化每个视图的标题行（上面还有选项卡） |
| `modal-pad` | 对话框遮罩 |

- 新页面的标题行要加 `clock-title`；新的吸顶元素用 `top-[var(--spacing-sticky-top)]`。
- 滚上去的内容会从时间块下面经过，和灵动岛一样，不用处理。但页面**自己停下来**的位置（刚打开、切视图、进入批量模式）不能有按钮被它挡住。已知的例外：外屏上切视图后，地层和市场的时间轴最右端（当前年份、手柄）停在时间块下面，往下拉一点就露出来。要避开得在标题下面多空 65px，不值得。
- 外屏横放（678×466）和往另一边转的展开横放没有真机量过，是推测的。

**对话框按钮**（无需响应式宽度）：
```tsx
<div className="flex gap-3 justify-end">
  <Button variant="outline" className="flex-1">取消</Button>
  <Button className="flex-1">确认</Button>
</div>
```

**模态对话框标准实现**：

所有模态对话框必须：
1. 支持 iOS safe-area-inset，避免被 Home Indicator 遮挡
2. 使用 `modal-overlay` 和 `modal-content` CSS 类，防止移动端水平滑动晃动

```tsx
{/* 模态对话框标准实现 */}
<div className="modal-overlay fixed inset-0 bg-black/50 flex items-center justify-center z-50 modal-pad">
  <div className="modal-content bg-card border border-border rounded-xl p-6 w-full max-w-md max-h-[85dvh] overflow-y-auto">
    {/* 对话框内容 */}
  </div>
</div>
```

关键属性说明：
| 属性 | 值 | 说明 |
|------|-----|------|
| 外层 `modal-overlay` | CSS 类 | 阻止触摸手势，防止页面晃动 |
| 外层 `modal-pad` | 工具类 | 四周 1rem，再加上各边的 safe-area（Home 条、iPhone Duo 的时间块），定义在 index.css |
| 内层 `modal-content` | CSS 类 | 允许垂直滚动，防止滚动穿透 |
| 内层 `max-h-[85dvh]` | 85% 动态视口高度 | 限制对话框最大高度 |
| 内层 `overflow-y-auto` | 自动滚动 | 内容过多时可滚动 |

**CSS 类定义**（位于 `src/index.css`）：
```css
/* 模态框遮罩层：阻止所有触摸手势 */
.modal-overlay {
  touch-action: none;
  overscroll-behavior: none;
  -webkit-overflow-scrolling: auto;
}

/* 模态框内容区：允许垂直滚动，防止滚动穿透 */
.modal-content {
  touch-action: pan-y;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}
```

### 列表项操作按钮

列表项的编辑/删除操作按钮采用**基于 hover 能力**的可见性策略：

| 设备类型 | 按钮可见性 |
|----------|-----------|
| 触摸设备（iPhone/iPad/Android） | 始终可见 |
| 鼠标设备（桌面电脑） | hover 时显示 |

> **重要**：使用 CSS 类 `hover-action-buttons` 而非 Tailwind 断点。该类基于 `@media (hover: hover)` 检测设备能力，而非屏幕尺寸。这确保 iPad 横屏（虽然宽度 > 1024px 但无 hover）也能正确显示按钮。

```tsx
<div
  className="hover-action-buttons flex items-center gap-1 text-muted-foreground"
  onClick={e => e.stopPropagation()}
>
  <IconButton variant="ghost" size="sm" label="编辑">
    <Pencil />
  </IconButton>
  <IconButton variant="ghost" size="sm" label="删除">
    <Trash2 />
  </IconButton>
</div>
```

**CSS 定义**（位于 `src/index.css`）：
```css
/* 触摸设备：始终可见 */
@media (hover: none) {
  .hover-action-buttons {
    opacity: 1 !important;
  }
}
/* 有 hover 能力的设备：默认隐藏，hover 时显示 */
@media (hover: hover) and (pointer: fine) {
  .hover-action-buttons {
    opacity: 0;
    transition: opacity 150ms;
  }
  .group:hover .hover-action-buttons {
    opacity: 1;
  }
}
```

**删除操作采用两阶段确认**（参考 FileListItem、LocationItem）：

1. 点击删除图标 → 显示"确认/取消"按钮
2. 点击确认 → 执行删除

```tsx
const [confirmingDelete, setConfirmingDelete] = useState(false);

{confirmingDelete ? (
  <div className="flex items-center gap-1">
    <Button variant="destructive" size="mini" onClick={handleDelete}>
      {t('confirm')}
    </Button>
    <Button variant="secondary" size="mini" onClick={() => setConfirmingDelete(false)}>
      {t('cancel')}
    </Button>
  </div>
) : (
  <IconButton
    variant="ghost"
    size="sm"
    label={t('delete')}
    onClick={() => setConfirmingDelete(true)}
    className="hover:text-destructive hover:bg-destructive/10"
  >
    <Trash2 />
  </IconButton>
)}
```

**优点**：
- 触摸设备友好（无需 hover）
- 防止误删（两阶段确认）
- 与桌面端 hover 体验兼容
- 无需额外依赖

### ToggleChip 组件

用于筛选标签、多选选项等可切换芯片场景：

```tsx
import { ToggleChip } from '@/components/ui/toggle-chip';

// 筛选标签
<div className="flex gap-2" role="listbox">
  <ToggleChip selected={filter === 'all'} onClick={() => setFilter('all')}>
    全部
  </ToggleChip>
  <ToggleChip selected={filter === 'active'} onClick={() => setFilter('active')}>
    进行中
  </ToggleChip>
</div>

// 类型选择（primary 变体）
<ToggleChip variant="primary" size="small" selected={type === 'image'}>
  <ImageIcon /> 图片
</ToggleChip>
```

| 变体 | 说明 |
|------|------|
| `default` | 选中时反色（bg-foreground） |
| `primary` | 选中时使用主色 |
| `outline` | 选中时边框高亮 |

### 输入框

```tsx
<input
  className="w-full px-3 py-2 bg-background border border-border rounded-lg
    focus:outline-none focus:ring-2 focus:ring-primary/50"
/>
```

### 导航链接

```tsx
<NavLink
  className={({ isActive }) =>
    `nav-link ${isActive ? 'text-foreground active' : 'text-muted-foreground'}`
  }
>
```

---

## 文件组织

```
src/
├── components/
│   ├── ui/                 # 基础 UI 组件
│   │   ├── StatusIndicator.tsx
│   │   ├── button.tsx
│   │   └── ...
│   ├── artworks/           # 作品相关组件
│   ├── editions/           # 版本相关组件
│   ├── chat/               # 对话相关组件
│   └── Layout.tsx          # 主布局（含宽度管理）
├── pages/                  # 路由页面
└── index.css               # 全局样式、CSS 变量
```

---

## 最佳实践

1. **不使用 emoji** - 所有图标使用 Lucide React
2. **使用 CSS 变量** - 颜色通过 `var(--xxx)` 引用
3. **响应式优先** - 从移动端开始设计
4. **触控友好** - 使用 Button/IconButton 组件确保 ≥ 44px 触控目标
5. **护眼配色** - 避免纯黑纯白
6. **统一布局** - 页面宽度由 Layout 管理
7. **语义化状态** - 使用 StatusIndicator 组件
8. **无障碍** - IconButton 必须提供 `label`，ToggleChip 使用 `role="option"`
9. **按钮位置** - Cancel 在左，Primary 在右（Apple HIG 规范）
10. **移动端底部导航** - 使用 `var(--spacing-nav-bottom)` 定位页面固定元素，自动适配 safe-area
11. **虚拟滚动列表** - 手机上跟着 `<main>` 滚（标题、筛选、搜索一起滚走），电脑上自己滚：`lg:h-[calc(100dvh-var(--spacing-chrome-desktop))]`。见 `useInfiniteVirtualList`
12. **响应式断点** - 以 `lg` (1024px) 为核心断点区分移动端/桌面端
