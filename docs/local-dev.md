# 本地开发指南

## 前置要求

- [Bun](https://bun.sh/) v1.4.5（锁文件 v3，CI 使用同一版本）
- [Node.js](https://nodejs.org/) v26.15.0 或更新的 26.x 安全版本（Node 26 LTS）；`.node-version` / `.nvmrc` 和 CI 固定安全基线 26.15.0
- 本机安装的 [Vercel CLI](https://vercel.com/docs/cli)（v69 或更新），`bun start` 会直接调用它；项目依赖里不再带 `vercel`
- [Git](https://git-scm.com/)
- 已部署的 Supabase 项目（见 `docs/database.md`）

Node 26.15.0 包含 [2026-12 安全更新](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)，以及此前 11 月（26.13.1）和 10 月（26.12.1）的安全更新。Vercel 按 `package.json` 的 `engines.node` 选择 26.x 主版本并管理补丁（它优先于 Project Settings 里的 Node 版本，两处不一致时构建日志会有一行提示）；构建日志会输出 `node --version`，函数实际版本需从运行日志核对。升级自管 Node 后应重启相应服务。

Node 26 在 Vercel 上的两点差异（2026-12 从 24 升上来时核对过）：

- 只影响 Node 函数（`api/export/*`、`api/import/*`、`api/cron/backup`、`api/fetch-title`）。聊天、模型列表、公开链接等 `runtime: 'edge'` 的路由不跑在 Node 上。
- 函数里的内置 `fetch` 换成 Undici 8，对支持的服务器默认走 HTTP/2。如果某个上游在 HTTP/2 下出问题，在 Vercel 环境变量里设 `VERCEL_FETCH_DISABLE_H2=1` 后重新部署可退回 HTTP/1.1（[Vercel 说明](https://vercel.com/changelog/node-js-26-lts-is-now-generally-available-on-vercel)）。

```bash
# 安装 Vercel CLI（如未安装）
bun add -g vercel
```

## 快速开始

```bash
# 1. 克隆仓库
git clone <repo-url>
cd aaajiao-inventory

# 2. 安装依赖
bun install

# 3. 链接 Vercel 项目
vercel link

# 4. 拉取环境变量
vercel env pull

# 5. 启动开发服务器
bun start
```

访问 http://localhost:3000

## 开发命令

| 命令 | 说明 |
|------|------|
| `bun start` | 完整 Vercel 环境（前端 + API，端口 3000）**推荐** |
| `bun run dev` | 仅 Vite 前端（端口 5173，无 API） |
| `bun run dev:api` | 仅 API 服务器（端口 3000） |
| `bun run build` | 构建生产版本（含 typecheck） |
| `bun run typecheck` | 仅 TypeScript 类型检查（比 build 快，不打包） |
| `bun run preview` | 预览生产构建 |
| `bun run lint` | ESLint 代码检查 |

## TypeScript 编译器

项目采用 [TypeScript 官方推荐的并存配置](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/#running-side-by-side-with-typescript-6-0)：

- `@typescript/native` 是稳定版 `typescript@7.0.2` 的 npm 别名，提供原生 `tsc`，用于 `bun run typecheck` 和 `bun run build`。
- `typescript` 是 `@typescript/typescript6@6.0.2` 的 npm 别名，提供兼容 API 和 `tsc6`；当前锁文件将底层编译器固定到 6.0.3。ESLint 与 Vercel 的 API 编译仍需这些接口，因为 TypeScript 7.0 不提供旧版 JavaScript 编译器 API。
- `typescript-eslint` 使用支持 TypeScript 6 的 8.71.0。`tsconfig` 移除 TS7 不再支持的 `baseUrl`，`@/*` 仍通过相对项目目录的 `paths` 解析。
- `tsconfig.api.json` 将 `api/**/*.ts` 运行时代码纳入类型检查，排除 `__tests__`；SDK 迁移错误会在本地与 CI 阻止构建。
- 根 `tsconfig.json` 显式设置 `rootDir: "."` 和 `types: ["node"]`，保留 Vercel API 编译的输出目录和 Node 全局类型；前端独立配置的类型范围不变。
- 根 `tsconfig.json` 的 `lib` 与 `tsconfig.api.json` 保持一致（`ES2023`、`DOM`、`DOM.Iterable`），改其中一处时两处一起改。Vercel 的 API 编译只读根配置，根配置没有 `target` 时按 ES2021 检查类型；不写 `lib`，每次构建日志都会对 `new Error(msg, { cause })` 和 `findLastIndex` 报 TS2554 / TS2550（部署仍会完成，所以容易被忽略）。这里只设 `lib`、不设 `target`，函数的编译产物不变。

```bash
bun install --frozen-lockfile
bunx --no-install tsc --version   # Version 7.0.2
bunx --no-install tsc6 --version  # Version 6.0.3
bun run typecheck
bun run lint
bun run test:run
bun run build
```

## 项目链接详解

### vercel link

将本地目录连接到 Vercel 项目，创建 `.vercel/` 目录存储项目 ID。

```bash
vercel link
# 交互式选择：
# ? Set up and deploy? [Y/n] n
# ? Which scope? <your-team>
# ? Link to existing project? [y/N] y
# ? What's the name of your existing project? aaajiao-inventory
```

### vercel env pull

从 Vercel 项目拉取环境变量到本地 `.env.local` 文件。

```bash
vercel env pull
# 创建 .env.local，包含 Development 环境的变量
```

**注意**：`.env.local` 已在 `.gitignore` 中，不会被提交。

## 环境变量

### 必需变量

| 变量 | 说明 | 来源 |
|------|------|------|
| `VITE_SUPABASE_URL` | Supabase 项目 URL | Supabase Dashboard → Settings → API |
| `VITE_SUPABASE_ANON_KEY` | Supabase 公开密钥 | 同上 |
| `SUPABASE_SERVICE_KEY` | Supabase 服务密钥（后端用） | 同上 |
| `ANTHROPIC_API_KEY` | Claude API 密钥 | [console.anthropic.com](https://console.anthropic.com/) |
| `OPENAI_API_KEY` | OpenAI API 密钥 | [platform.openai.com](https://platform.openai.com/) |
| `ALLOWED_EMAILS` | **服务端**白名单（实际安全边界）| 自定义 |
| `VITE_ALLOWED_EMAILS` | **客户端**白名单（仅 UX，必须与 `ALLOWED_EMAILS` 同值）| 自定义 |

> ⚠️ **必须同时配置 `ALLOWED_EMAILS` 和 `VITE_ALLOWED_EMAILS`，值保持一致**。
> 客户端那个只控登录页 UI 反馈（VITE\_ 前缀会打包进 client bundle）；服务端那个才是实际拦截 API 调用的安全边界。
> 缺 `ALLOWED_EMAILS` 时：production 部署 v1.3.5 起会 **fail-closed**（API 全拒绝并打 CRITICAL log）；preview / 本地 dev 会 warn + 放行。
> 历史教训：v1.3.5 之前没设 `ALLOWED_EMAILS` 会静默放行任何 Google 用户（仅客户端检查可被绕过），导致 LLM 账单可被任意烧。

### 可选变量

无。v1.10 起移除 `THINKING_BUDGET`：Claude 5 系列不接受 `budgetTokens`，深度推理开关改为切换 effort（off → `low` / on → `high`），见 [ai-chat-tools.md](ai-chat-tools.md#深度推理thinking-模式)。

### 变量前缀规则

| 前缀 | 可访问范围 |
|------|-----------|
| `VITE_` | 前端 + 后端（会打包到客户端） |
| 无前缀 | 仅后端（API 函数） |

### 手动配置

如果无法使用 `vercel env pull`，可手动创建 `.env.local`：

```bash
VITE_SUPABASE_URL=https://xxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
SUPABASE_SERVICE_KEY=eyJhbGciOi...
ANTHROPIC_API_KEY=sk-ant-xxx
OPENAI_API_KEY=sk-xxx
ALLOWED_EMAILS=your@email.com
VITE_ALLOWED_EMAILS=your@email.com
```

## Vite + Vercel Dev 兼容性

### 问题

`vercel.json` 中的 SPA rewrites 规则会拦截 Vite 的内部请求（如 `/@vite/client`），导致开发时 500 错误。

### 解决方案

使用 `--local-config` 参数指定空配置文件：

```bash
vercel dev --local-config vercel-dev.json
```

`bun start` 已封装此命令。

### 配置文件说明

| 文件 | 用途 |
|------|------|
| `vercel.json` | 生产环境配置（含 SPA rewrites） |
| `vercel-dev.json` | 本地开发配置（空，禁用 rewrites） |

## 热更新

### 自动热更新（无需重启）

- `src/**/*` - 所有前端代码
- `src/index.css` - TailwindCSS 样式
- `public/` - 静态资源
- `src/locales/` - i18n 翻译文件

### 需要重启服务器

- `api/**/*.ts` - API 函数
- `vite.config.ts` - Vite 配置
- `package.json` - 依赖变更
- `.env.local` - 环境变量
- `tsconfig*.json` - TypeScript 配置
- `vercel*.json` - Vercel 配置

## 目录结构

```
aaajiao-inventory/
├── api/                    # Vercel Functions（后端 API）
│   ├── chat.ts            # AI 对话
│   ├── export/            # 导出功能
│   ├── import/            # 导入功能
│   └── lib/               # API 工具函数
├── src/                    # 前端源码
│   ├── components/        # React 组件
│   ├── pages/             # 页面组件
│   ├── hooks/             # 自定义 Hooks
│   ├── contexts/          # React Context
│   ├── lib/               # 工具函数和类型
│   └── locales/           # i18n 翻译
├── public/                 # 静态资源
├── supabase/              # 数据库 schema + 迁移文件
├── .vercel/               # Vercel 项目链接（自动生成）
├── .env.local             # 本地环境变量（自动生成）
└── vercel-dev.json        # 本地开发配置
```

## 数据库迁移

数据库变更通过 `supabase/migrations/` 目录管理。在 Supabase Dashboard → SQL Editor 中手动执行：

```bash
# 查看待执行的迁移文件
ls supabase/migrations/
```

**部署顺序**：先部署代码（确保写入包含 user_id），再执行数据库迁移（添加 RLS 策略）。

---

## 常见问题

### 端口 3000 被占用

```bash
# 方法 1：使用其他端口
vercel dev --local-config vercel-dev.json --listen 3001

# 方法 2：查找并终止占用进程
lsof -i :3000
kill -9 <PID>
```

### 环境变量不生效

1. 确认 `.env.local` 文件存在且内容正确
2. 检查变量名拼写（区分大小写）
3. 前端变量需要 `VITE_` 前缀
4. 重启开发服务器

### API 返回 401 Unauthorized

检查 `ALLOWED_EMAILS`（服务端）和 `VITE_ALLOWED_EMAILS`（客户端）**两个都**包含你的登录邮箱：

```bash
# .env.local
ALLOWED_EMAILS=your@email.com,another@email.com
VITE_ALLOWED_EMAILS=your@email.com,another@email.com
```

如果错误是 "Server auth misconfigured" + 后端 log 有 `CRITICAL: ALLOWED_EMAILS not configured` —— production 环境的 `ALLOWED_EMAILS` 没设，v1.3.5 起这是 fail-closed 行为（拒绝所有 auth 而不是静默放行）。修复：在 Vercel 加上同名变量，值与 `VITE_ALLOWED_EMAILS` 一致。

### Google OAuth 回调失败

确保 Google Cloud Console 中添加了本地回调 URL：

```
http://localhost:3000/auth/callback
```

### Supabase 连接失败

1. 检查 `VITE_SUPABASE_URL` 格式：`https://xxx.supabase.co`
2. 确认 Supabase 项目处于活跃状态
3. 检查 RLS 策略是否正确配置

### AI 对话无响应

1. 检查 `ANTHROPIC_API_KEY` 或 `OPENAI_API_KEY` 是否有效
2. 确认 API 额度未用尽
3. 查看浏览器 DevTools Network 面板中的错误信息

## 调试技巧

### 查看 API 日志

`vercel dev` 会在终端输出 API 函数的日志。

### React Query Devtools

开发模式下，页面右下角有 React Query Devtools 按钮，可查看缓存状态。

### 网络请求

浏览器 DevTools → Network 面板，筛选 `api/` 查看 API 请求。

## 生产构建测试

```bash
# 构建
bun run build

# 本地预览（不含 API）
bun run preview

# 完整预览（含 API）
vercel build && vercel dev --local-config vercel-dev.json
```

## 依赖升级约束

- AI SDK 7、React adapter 4、Anthropic/OpenAI provider 4 和 provider-utils 5 一起升级，保持同一代协议。聊天接口迁移见 `docs/ai-chat-tools.md`。
- Puppeteer 与 puppeteer-core 固定 `25.19.0`（Chrome 158），匹配 `@sparticuz/chromium-min 158.0.1`；后者及 `api/export/pdf.ts` 的下载包地址必须一起更新。配对方法：`node_modules/puppeteer-core/lib/puppeteer/revisions.js` 里的 Chrome 主版本要等于 Chromium 包的主版本，没有对应 Chromium 包的 Puppeteer 版本不用（25.12–25.18 对应 Chrome 154–157，就没有包）。Puppeteer 26 是主版本升级，等出现对应的 Chromium 包再评估。升级后用新旧两套各渲染一次同一份 catalog HTML 对比 PDF（153 → 158 时除 Producer 和时间戳外逐字节相同），再在 Vercel 部署上真实导出一次。
- `@supabase/supabase-js` 使用精确版本；`@types/jszip` 已移除，JSZip 自带类型。
- `package.json` 中按版本范围限定的 overrides 只剩 AJV 8 和 minimatch 10，用于更新开发工具固定的间接依赖，保持原有主版本；上游解除旧版本固定后可删除对应规则。
- `vercel`、`@vercel/node` 与 `@vercel/build-utils` 不放进项目依赖（2026-12-30 移除）：它们把 tar 7、undici 5 等固定在没有修复的旧版本，而项目只用到命令行和两个类型。`bun start` 用本机的 Vercel CLI；函数的 `VercelRequest` / `VercelResponse` 类型在 `api/lib/vercel-http.ts`；线上构建用的是 Vercel 自己的 CLI，不读项目里的版本。本机的 CLI 用 `bun add -g vercel@latest` 更新。
- 安全审计需区分 `bun audit` 与 `bun audit --production`；命中公告还需核对实际执行路径。
- 2026-12-23 `bun audit --production` 清零：`@vercel/blob` 升到 3（代码与 2.9.0 相同，只是要求 Node 22 以上并换用 `@vercel/oidc` 6），带走了被固定在 4.1.11 的旧版 `zod`；同时用 `api/lib/public-page.ts` + `api/lib/page-title.ts`（`parse5` 8）替换了 `open-graph-scraper`：它依赖的 cheerio 1.2 固定在有公告的 css-what 6、domutils 3 和 parse5 7，上游没有可用的修复版本。移除 Vercel 工具包后（2026-12-30）完整审计剩 3 条，都是中等级别、只在构建工具链：`glob` 11 和它带的 `minimatch` 10，由 vite-plugin-pwa 的 `workbox-build` 7.4.1 固定（`glob ^11.0.1`），修复版本是 glob 13。

### 例行更新

- `.github/dependabot.yml`：Dependabot 每周一检查 Bun 依赖和 GitHub Actions。minor / patch 合并成一个 PR，major 各自一个 PR；发布未满 3 天的版本不提。上面几条手动约束对应其中的 ignore 列表（AI SDK 一族、Puppeteer 与 Chromium 包、两个 TypeScript 编译器、Vercel builder、`@types/node` 主版本），这些仍然手动升级。
- GitHub 的依赖图不读取 `bun.lock`，Dependabot alerts 看不到间接依赖；安全公告以 `bun audit` 和 `bun audit --production` 为准。
- 手动刷新时同样只取发布满 3 天的版本：`bun update --minimum-release-age=259200`（`bun add` 同理）。安全修复需要更新的版本时，用 `--minimum-release-age-excludes=<包名>` 单独放行。
- Node.js 基线跟随所在 LTS 线的安全发布：新的安全版本发布后，同步修改 `.node-version`、`.nvmrc`、`engines.node` 和本文档开头的版本说明。
