# 性能模式

本文档描述项目中使用的性能优化模式。

---

## 虚拟滚动 + 无限加载

列表页面（作品、版本）使用 `useInfiniteVirtualList` hook，结合：
- **TanStack React Query** `useInfiniteQuery` 用于游标分页
- **TanStack Virtual** `useVirtualizer` 仅渲染可见项

### 关键要求

- 滚动容器：手机上是 `<main>`（标题、筛选、搜索跟着滚走），电脑上是列表自己，必须有明确高度（`lg:h-[calc(100dvh-var(--spacing-chrome-desktop))]`）。hook 自己判断，页面只挂 `listRef`
- 内部容器使用 `virtualizer.getTotalSize()` 设置高度
- 项目使用 `transform: translateY()` 绝对定位，位置是 `row.start - rowOffset`：`start` 从滚动容器顶部算起，手机上要扣掉列表上面那一段
- `queryKey` 变了（换筛选、改搜索词、返回）hook 自己把列表滚回顶部，页面不用管。手机上不滚：`<main>` 的位置归 `useMainScrollRestoration` 管
- 跨过 1024px（iPad 转屏、拉窄窗口）时滚动容器会换，hook 把最上面那一行带到新容器里
- 量过的行高按历史记录存着（`useHistoryRecord`），返回时总高度一开始就对，滚动位置才能落回原来那一行

### 关键文件

- `src/hooks/useInfiniteVirtualList.ts` - 虚拟滚动 + 无限加载 hook

---

## 路由懒加载

非关键页面使用 `React.lazy()` 进行代码分割：
- Chat、Import、Settings 按需加载
- 减少初始包体积

### 示例

```tsx
const Chat = React.lazy(() => import('./pages/Chat'));
const Settings = React.lazy(() => import('./pages/Settings'));
```

---

## 查询缓存 & 离线支持

React Query 提供：
- 5 分钟过期时间（数据视为新鲜）
- 24 小时垃圾回收（匹配 IndexedDB 持久化）
- 自动后台刷新
- 变更时查询键失效
- **离线优先模式**（`networkMode: 'offlineFirst'`）
- **IndexedDB 持久化**（通过 `PersistQueryClientProvider`）

### 关键文件

- `src/lib/queryClient.ts` - 离线优先配置的查询客户端
- `src/lib/indexedDBPersister.ts` - IndexedDB 持久化器
- `src/hooks/useNetworkStatus.ts` - 网络状态 hook
- `src/components/ui/NetworkIndicator.tsx` - 离线横幅

### 网络状态检测

`useNetworkStatus` 使用多层检测机制，不依赖 `navigator.onLine` 判断恢复：

1. **`online`/`offline` 事件** — 浏览器原生事件，快速响应断网/恢复
2. **`visibilitychange` + fetch 探测** — 切回页面时 `fetch /api/health` 验证真实连通性
3. **离线时立即探测 + 15s 轮询** — 进入离线状态立即验证，之后每 15 秒重试
4. **5 秒超时** — `AbortController` 防止探测请求挂起

**判定逻辑**：收到任何 HTTP 响应（含 4xx/5xx）即判定在线（网络可达），只有 fetch 抛异常（网络不通/超时）才判定离线。在线时不轮询，零开销。

> 注意：`navigator.onLine` 只检测网络接口是否连接，不验证实际互联网可达性，仅用于初始值和快速离线检测。

### 设计决策

**只读离线模式**：用户可以在离线时浏览缓存数据，但编辑需要网络连接。这简化了心智模型并避免同步冲突。

---

## 搜索防抖

搜索输入使用 `use-debounce` 库实现防抖，减少 API 请求：

```typescript
import { useDebounce } from 'use-debounce';

const [searchQuery, setSearchQuery] = useState('');
const [debouncedSearchQuery] = useDebounce(searchQuery, 300);

// 使用 debouncedSearchQuery 作为查询参数
const filters = useMemo(() => ({
  search: debouncedSearchQuery,
}), [debouncedSearchQuery]);
```

### 注意

- **`useDeferredValue`** 用于渲染优化，不减少 API 请求
- **`useDebounce`** 真正的防抖，用户停止输入后才触发搜索

### 关键文件

- `src/components/ui/SearchInput.tsx` - 支持 IME 的搜索输入框
- `src/pages/Artworks.tsx`、`Editions.tsx`、`Locations.tsx` - 使用防抖搜索

---

## 组件拆分与 Memoization

大型组件（300+ 行）应拆分为更小的子组件，遵循 React 最佳实践：

### 拆分原则

- **每个文件 < 300 行**：提高可读性和可维护性
- **单一职责**：每个组件只做一件事
- **提取工具函数**：将纯函数逻辑移至独立的 `*Utils.ts` 文件
- **提取类型定义**：将类型移至 `types.ts` 文件

### Memoization 模式

使用 `React.memo()` 包装子组件以避免不必要的重渲染：

```typescript
// ✅ 好：使用 memo 包装子组件
export const ArtworkListCard = memo(function ArtworkListCard({
  artwork,
  selectMode,
  isSelected,
  onToggleSelect,
}: ArtworkListCardProps) {
  // ...
});
```

### 函数式 setState

使用函数式更新避免闭包陷阱和不必要的依赖：

```typescript
// ✅ 好：函数式更新，无需依赖 selectedIds
const toggleSelect = useCallback((id: string) => {
  setSelectedIds(prev => {
    const newSet = new Set(prev);
    if (newSet.has(id)) newSet.delete(id);
    else newSet.add(id);
    return newSet;
  });
}, []);  // 空依赖数组
```

### 静态 JSX 提升

将不变的 JSX 提升到组件外部：

```typescript
// ✅ 好：静态 JSX 在组件外部定义
const emptyStateIcon = <Inbox className="w-10 h-10 mx-auto mb-2" />;

function FileList({ files }: Props) {
  if (!files.length) return emptyStateIcon;
  // ...
}
```

### 已拆分的组件

| 原文件 | 拆分后 | 行数变化 |
|--------|--------|----------|
| `FileList.tsx` | FileListItem, FileGridItem, FilePreviewModal, ImageThumbnail, ImagePreview, FileDeleteConfirmDialog | 497 → 212 |
| `HistoryTimeline.tsx` | HistoryEntry, HistoryMergedGroup, AddNoteSection, historyUtils, historyTypes | 564 → 235 |
| `EditionDetail.tsx` | EditionInfoCard, editionDetailUtils | 529 → 321 |
| `Artworks.tsx` | FilterPanel, SelectionToolbar, ArtworkListCard, useArtworksSelection | 566 → 408 |
| `Settings.tsx` | ModelSettings, ExportSettings, AccountSettings, useModelSettings, useExport | 800+ → 23 |
| `ArtworkDetail.tsx` | ArtworkEditForm, EditionsSection, DeleteConfirmDialog | 900+ → 418 |
| `MDImport.tsx` | UploadStep, PreviewStep, ResultStep | 500+ → 333 |

### 组件目录统计

| 目录 | 文件数 | 职责 |
|------|--------|------|
| editions/ | 15 | 版本详情、历史时间线、位置管理 |
| files/ | 11 | 文件上传、预览、列表显示 |
| settings/ | 10 | 模型配置、导出设置、账户管理 |
| import/ | 8 | Markdown 导入、缩略图迁移 |
| artworks/ | 7 | 作品列表、筛选、批量选择 |
| artwork/ | 6 | 作品编辑表单 |
| chat/ | 4 | AI 对话界面 |
| ui/ | 16 | 基础 UI 组件 |

---

## 查询键管理

使用 `queryKeys.ts` 中的查询键工厂进行统一管理：

```typescript
// src/lib/queryKeys.ts
export const queryKeys = {
  artworks: {
    all: ['artworks'] as const,
    list: (filters: ArtworkFilters) => ['artworks', 'list', filters] as const,
    detail: (id: string) => ['artworks', 'detail', id] as const,
  },
  // ...
};
```

### 缓存失效

使用 `src/lib/cacheInvalidation.ts` 中的集中式辅助函数：

```typescript
import { invalidateArtworks } from '@/lib/cacheInvalidation';

// 在变更后
await invalidateArtworks(queryClient);
```

---

## AI Prompt Caching（仅 Anthropic）

`api/chat.ts:buildSystemMessage()` 给 Claude 路径的 system prompt 注入 `providerOptions.anthropic.cacheControl = { type: 'ephemeral' }`，让 1400+ 字符的 system prompt 走 5 分钟 ephemeral cache：

- **节省**：连续对话场景下输入 token ~30%（cache hit 走折扣价）
- **范围**：仅 Anthropic 路径。OpenAI 路径返回原始 string，请求体不含 cacheControl
- **TTL**：5 分钟（默认），可在 d.ts 类型签名里改 `'1h'`

### Anthropic 服务端 compaction

`api/chat.ts` 给 Anthropic 路径注入 `providerOptions.anthropic.contextManagement.edits = [{ type: 'compact_20260112' }]`：服务端在接近 context window 时自动压缩历史，比客户端粗糙的 `JSON.stringify().length / 3` 估算精准。OpenAI 路径仍走 `api/lib/message-utils.ts:prepareMessagesForModel` 客户端兜底（OpenAI 无等效官方机制）。

详见 [docs/ai-chat-tools.md](./ai-chat-tools.md#prompt-caching仅-anthropic-路径)。
