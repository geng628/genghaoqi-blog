# genghaoqi-blog (v2)

基于 **Astro 5 + Tailwind CSS v4 + TypeScript** 重构的个人技术笔记博客项目，以「晴朗暖纸 / 深夜台灯」为视觉基调，面向**个人日常查阅、体系沉淀与长期迭代**设计。

## 核心特性

- **暖调书房双主题**：浅色暖纸 + 深色台灯手动切换，零闪烁初始化并持久化偏好；代码块采用 Shiki 双主题高亮，随主题实时切换。
- **全局 `⌘K` / `/` 全文搜索**：直接索引标题、标签与正文代码片段（支持中文与英文标识符），带关键词高亮摘要与键盘导航。
- **长文阅读增强**：顶部阅读进度条、右侧跟随滚动的大纲目录（TOC）、`rCore` 专栏左侧目录树、代码块语言头与一键复制、图片点击灯箱放大、自适应响应式表格。
- **无缝衔接现有内容源**：持续读取 `~/blog-content`（唯一内容真源，不重复提交文章到本仓库），开发模式下改文章自动热更新；自动跳过 0 字节空草稿、自动兜底暂缺 Frontmatter 的草稿；完整兼容原 Hugo URL 与旧链接跳转别名。

## 目录结构

```text
genghaoqi-blog/
├── astro.config.mjs           # Astro + Tailwind v4 + Shiki 双主题 + ~/blog-content 热监听
├── scripts/
│   ├── sync-content.mjs       # 从 ~/blog-content 同步笔记与图片到 src/content/notes/
│   ├── new-note.mjs           # 一键新建带标准 Frontmatter 的笔记
│   └── deploy.sh              # 分支防呆检查 -> 静态构建 -> 发布 /var/www/blog 并备份
├── public/fonts/              # 本地 Inter & JetBrains Mono 字体（零外链延迟）
└── src/
    ├── config/site.ts         # 站点元信息、导航与专栏书架配置（新增专栏改这里）
    ├── content.config.ts      # Astro Content Layer Zod 校验定义
    ├── lib/                   # 笔记读取、字数/阅读时长、摘要、旧别名解析
    ├── styles/global.css      # 暖纸/台灯双主题变量与排版体系
    ├── layouts/               # BaseLayout / NotePage / RedirectPage
    ├── components/            # Header / SearchModal / NoteCard / TOC / SeriesSidebar / ProseEnhancer
    └── pages/                 # 首页书桌 / 随记 / rCore / 标签 / search-index.json / index.xml / 404
```

## 日常开发与写作

```bash
# 1. 本地实时预览（自动同步 ~/blog-content 并监听文章变动）
npm run dev

# 2. 一键新建笔记（自动写入 ~/blog-content）
npm run new -- "文章标题" --tags "PostgreSQL,源码阅读"
npm run new -- "第七章：管道" --series rcore --slug chapter-7 --tags "rCore,OS"

# 3. 类型与静态构建校验
npm run check
npm run build

# 4. 合并到 main 后安全部署上线（支持先 --dry-run 预演）
npm run deploy -- --dry-run
npm run deploy
```

## 维护约定

- 所有功能或样式迭代先建独立分支（如 `feat/...`、`style/...`），本地预览确认无误后再合并入 `main`。
- `scripts/deploy.sh` 默认仅允许在干净的 `main` 分支部署到线上服务器。

## 雷姆昼夜独立双画册与自定义图片 / 动图指南

本博客内置「**昼间画册 / 夜间画册完全独立解耦 + 开屏画境 / 藏书票双栖**」书志背景体系（配置入口为 `src/config/theme-bg.ts`，视觉资源存放在 `public/images/bg/`），所有偏好自动独立持久化到 `localStorage` 且首屏零闪烁初始化：

- **展示形态**：顶栏菜单可一键切换：
  - `开屏画境`（默认）：首页顶部保留舒展透明开屏画窗 + 中央高通透硫酸宣纸（浅色）/ 哑光月岩墨黑（深色 `#111318`）装帧书页，进入长文自动收起顶部大留白直入阅读；面板内置 **书页透度（`rem-clarity`）** 两档调节：
    - `清透`（默认）：浅色 `0.56` 首页 / `0.64` 长文、深色 `0.62` 首页 / `0.78` 长文，随时透过书页清晰欣赏雷姆，同时配合微加深/提亮字体与轻柔衬光保持锐利阅读对比度；
    - `护眼`：浅色 `0.72 / 0.78`、深色 `0.78 / 0.88`，适合长时间深度精读长篇源码笔记；
  - `藏书票`：回归原生无框宣纸 / 月岩墨黑底面，首页左侧「序言」下呈现双线尖角贴入插页（昼间 `PLATE I~VI` / 夜间 `NOCTURNE I~IV`），桌面端右下角留白呈现羽化伴读浮景或昼间第 6 档透明全身立绘，移动端自动收为卷末尾花藏书印；点击插页或赏图键进入**昼夜双馆藏博物馆装裱灯箱**（昼间象牙宣纸双线卡纸 / 夜间月岩双细银线装裱）。
- **昼夜独立双画册**（切昼夜互不覆盖另一画册偏好）：
  - **昼间画册（浅色宣纸，存储键 `rem-day-scene`，3×2 面板）**：`圣堂`（静图 / 15s 飘瓣动态，默认）｜`樱枝`（纯白宣纸 `multiply` 渗印）｜`晚霞`（云海微笑）｜`花影`（纯白花影闭目微笑）｜`暮霞`（2K 暮霞花原逆光花冠）｜开屏画境第 6 格内置 `换一幅 ↻` 随机切换，藏书票形态独享第 6 档 `官图`（正版透明全身立绘）。
  - **夜间画册（深色月岩 `#111318`，存储键 `rem-night-scene`，2×2 面板）**：`紫薇`（2K 月夜紫薇与白蝶，默认）｜`花原`（月夜花原逆光侧影）｜`冬雪`（2K 静图 / 15s 冬夜飘雪动态）｜`暮霞`（2K 暮霞花原逆光花冠）。
- **自定义替换自己的图片或动态循环视频**：
  1. 将高清图片（`.webp` / `.png` / `.jpg` / `.gif`）或无音轨循环静音视频（`.webm` / `.mp4`，推荐用 `ffmpeg -i input.mp4 -an -c:v copy output.webm` 剥离音轨）放入 `public/images/bg/`。
  2. 打开 `src/config/theme-bg.ts`，修改 `DAY_SCENES`（昼间）或 `NIGHT_SCENES`（夜间）中的对应条目：
     - 替换静图：更新 `staticSrc`；
     - 启用动态循环视频：设置 `hasLiveVideo: true`，并填写 `liveVideoSrc` 与首帧占位图 `livePosterSrc`；
     - 微调构图焦点：按需调整 `frontispiecePos`（开屏画境焦点）以及 `platePos` / `cornerPos`（藏书票插页与右下角焦点）。
  3. 运行 `npm run check && npm run build` 校验构建即可生效。
