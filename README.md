# genghaoqi-blog (v2)

基于 **Astro 5 + Tailwind CSS v4 + TypeScript** 构建的个人技术笔记博客项目，采用「晴朗暖纸 / 深夜月岩」书志视觉体系与「开屏画境 / 藏书票」双栖背景架构，面向**个人日常查阅、体系沉淀与 60fps 零卡顿阅读体验**设计。

## 核心特性

- **0ms 留壳换芯静态路由（`src/lib/router/`）**：内置 LRU 页面缓存、`HTMLTemplateElement` 预解析、分层视口/悬停预取与 `inFlight` 去重，切页仅替换 `<main class="paper-main">` 内部节点，固定顶栏、背景视频、搜索弹窗与页脚常驻 DOM 绝不销毁；互动文章内联脚本自动纳入页面级安全作用域并在切离时完整回收监听与定时器。
- **昼夜独立双画册与双栖书志背景（`src/lib/backdrop/`）**：浅色宣纸与深色月岩（`#111318`）独立持久化偏好，支持「开屏画境 / 藏书票」一键切换、WebM / Safari H.264 MP4 双源动态壁纸自动降级与闲置粒子画布 `0×0` 显存释放；**新增背景画作仅需改动 `src/config/theme-bg.ts` 一处**。
- **全局 `⌘K` / `/` 全文搜索与统一浮层栈（`src/lib/overlay-stack.ts`）**：统一管理搜索框、正文大图灯箱、全屏赏图灯箱与顶栏控制面板的 `--z-*` 层次、`Esc` 栈优先级、打开搜索互斥与引用计数 `body` 滚动锁。
- **构建期长文增强（`src/lib/rehype-prose-enhance.mjs`）**：在构建期直接生成 `.code-frame` 复制栏、`.table-wrap` 响应式书本表格、与 `github-slugger` 严格一致的 `.heading-anchor` 锚点，以及受管互动文章脚本标记，彻底消除客户端长文首帧 Long Task。
- **无缝衔接内容源与单一真源专栏扩展**：读取 `~/blog-content`（唯一内容真源，不重复提交文章到本仓库），开发模式自动热监听同步；**新增专栏仅需在 `src/config/site.ts` 的 `SERIES_MAP` 中添加一项**，路由、顶栏匹配与预取正则自动生效。

## 目录结构

```text
genghaoqi-blog/
├── astro.config.mjs                # Astro 5 + Tailwind v4 + Shiki 双主题 + rehypeProseEnhance + 热监听
├── ops/
│   ├── nginx-genghaoqi.conf        # 归档：原自建 VPS Nginx HTTP/2 + Gzip + 分级缓存配置
│   └── apply-nginx-perf.sh         # 归档：原 Nginx 备份、重载与响应头复验脚本
├── public/
│   ├── _headers                    # Cloudflare Pages 分级缓存头与 *.pages.dev 防收录规则
│   └── ...                         # 本地 WebFont、纸纹底图与昼夜双画册媒体资产
├── scripts/
│   ├── sync-content.mjs            # 从 ~/blog-content 同步笔记与图片到 src/content/notes/
│   ├── new-note.mjs                # 一键新建带标准 Frontmatter 的笔记
│   ├── check-file-sizes.mjs        # 源码单文件 <= 450 行体量门禁
│   ├── verify-regression.mjs       # 基于 ego-browser 的 9 项浏览器回归与性能门禁
│   └── deploy.sh                   # 分支防呆检查 -> 静态构建 -> 发布 Cloudflare Pages 并推送私有内容备份
├── tests/
│   ├── unit/                       # Node 原生 node:test 零依赖核心单测套件
│   └── e2e/                        # 浏览器回归与性能子套件
└── src/
    ├── config/
    │   ├── site.ts                 # 站点元信息、导航与专栏配置（新增专栏仅改此处）
    │   └── theme-bg.ts             # 昼夜双画册与构图/羽化配置（新增背景图仅改此处）
    ├── types/search.ts             # 全文检索文档唯一类型定义
    ├── content.config.ts           # Astro Content Layer Zod 校验定义
    ├── lib/
    │   ├── dom-utils.ts            # 唯一 escapeHtml、低带宽/减弱动效探测与空闲调度
    │   ├── overlay-stack.ts        # 全局浮层栈（Esc 优先级、Cmd+K 互斥与滚动锁）
    │   ├── header-controller.ts    # 固定顶栏滑动指示条（0 FSL）与吸顶哨兵控制器
    │   ├── search-engine.ts        # 全文检索评分、高亮摘要与索引预热引擎
    │   ├── router/                 # 0ms 局部静态路由器（cache / assets / prefetch / shell-sync / page-scripts）
    │   ├── backdrop/               # 双栖背景运行时（state / video / particles / handles / sync / template-helpers）
    │   ├── markdown.ts / notes.ts / note-routes.ts / rehype-prose-enhance.mjs
    ├── styles/                     # 按子系统拆分的 CSS（global.css 按序 @import 13 个职责模块，零场景 ID 硬编码）
    ├── layouts/                    # BaseLayout / NotePage / RedirectPage
    ├── components/                 # Header / Footer / SearchModal / ProseEnhancer / RemDualBackdrop / RemGalleryLightbox / TOC / SeriesIndexView / NoteRouteView
    └── pages/                      # index / posts / series / [series] 动态专栏路由 / tags / search-index.json / index.xml / 404
```

## 日常开发、验证与写作

```bash
# 1. 本地实时预览（自动同步 ~/blog-content 并监听文章变动）
npm run dev

# 2. 一键新建笔记（自动写入 ~/blog-content）
npm run new -- "文章标题" --tags "PostgreSQL,源码阅读"
npm run new -- "第七章：管道" --series rcore --slug chapter-7 --tags "rCore,OS"

# 3. 静态类型检查、构建与自动化门禁
npm run check           # 同步内容 + astro check（0 errors / 0 warnings）
npm run build           # 生成静态产物 dist/
npm run test:unit       # Node 原生零依赖单测套件
npm run check:sizes     # 源码单文件 <= 450 行体量守卫
npm run test:e2e        # ego-browser 9 项回归与性能门禁（默认 http://127.0.0.1:4323/）

# 4. 合并到 main 后安全部署上线到 Cloudflare Pages（支持先 --dry-run 预演）
npm run deploy -- --dry-run
npm run deploy
```

## 雷姆昼夜独立双画册与自定义图片 / 动图指南

配置入口为 `src/config/theme-bg.ts`，视觉资源存放在 `public/images/bg/`，所有偏好自动独立持久化到 `localStorage` 且首屏零闪烁初始化：

- **展示形态**：顶栏菜单一键切换「开屏画境」（全站统一开屏画窗 + 清透 / 护眼两档硫酸宣纸与月岩书页）或「藏书票」（回归原生宣纸/月岩底面、首页左栏插页、桌面端右下角伴读浮景与博物馆装裱灯箱）。
- **昼夜独立双画册**（切昼夜互不覆盖另一画册偏好）：
  - **昼间画册（`rem-day-scene`）**：`圣堂`（静图 / 15s 飘瓣动态，默认）｜`樱枝`（纯白宣纸 `multiply` 渗印）｜`晚霞`｜`花影`｜`暮霞`｜藏书票独享 `官图`（透明全身立绘）。
  - **夜间画册（`rem-night-scene`）**：`紫薇`（默认）｜`花原`｜`冬雪`（静图 / 15s 冬夜飘雪动态）｜`暮霞`。
- **新增或替换图片 / 动态循环视频（仅改 1 处配置）**：
  1. 将静态图（`.webp` / `.png` / `.jpg`）或无音轨静音循环视频（`.webm` + Safari 硬件直通 H.264 `.mp4`）放入 `public/images/bg/`；
  2. 在 `src/config/theme-bg.ts` 的 `DAY_SCENES` 或 `NIGHT_SCENES` 中新增/修改条目（配置 `staticSrc`、`frontispiecePos`、`frontispieceFrame`、`bookplateStyle`，动态场景同时配置 `hasLiveVideo`、`liveVideoSrc`、`liveVideoMp4Src`、`livePosterSrc`），无需改动任何 CSS 或组件代码；
  3. 运行 `npm run check && npm run build && npm run test:unit` 校验生效。
