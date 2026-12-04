# genghaoqi-blog (v2)

基于 **Astro 5 + Tailwind CSS v4 + TypeScript** 重构的个人技术笔记博客项目，以「晴朗暖纸 / 深夜台灯」为视觉基调，面向**个人日常查阅、体系沉淀与长期迭代**设计。

## 核心特性

- **暖调书房双主题**：浅色暖纸 + 深色台灯手动切换，零闪烁初始化并持久化偏好；代码块采用 Shiki 双主题高亮，随主题实时切换。
- **全局 `⌘K` / `/` 全文搜索**：直接索引标题、标签与正文代码片段（支持中文与英文标识符），带关键词高亮摘要与键盘导航。
- **长文阅读增强**：顶部阅读进度条、右侧跟随滚动的大纲目录（TOC）、`rCore` 专栏左侧目录树（支持 `按最新 / 按章节` 切换）、代码块语言头与一键复制、图片点击灯箱放大、自适应响应式表格。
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
