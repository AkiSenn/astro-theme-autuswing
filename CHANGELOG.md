# Changelog / 更新日志

本项目遵循语义化版本约定（Semantic Versioning）。

## [0.2.2] - 2026-12-11

写作提示框升级、代码块换行开关、键盘快捷键速查弹窗与 README 多端展示图。

### Added / 新增

- **语义化 Markdown 提示框（Callouts）**：升级 GitHub 风格 `> [!NOTE]` / `[!TIP]` / `[!IMPORTANT]` / `[!WARNING]` / `[!CAUTION]`，新增内置轻量 SVG 图标、日夜双色独立语义配色、中英文自动标题以及自定义标题语法（如 `> [!TIP] 小技巧`），构建时零客户端 JS 渲染。
- **代码块一键自动换行**：在代码块右上角工具栏「复制」旁新增「换行」切换按钮，长命令与日志无需横向拖动，折行自动悬挂对齐行号。
- **键盘快捷键与 `?` 速查弹窗**：任意非输入状态下按 `?` 呼出快捷键面板，支持 `t` 循环切换明暗模式、`[` 收起/展开文章目录、`g h / g a / g t` 快速跳转及 `/` 搜索。
- **README 多端实机展示图与一键部署入口**：新增随 GitHub 浅/深色自动切换的多端 Showcase 展示图，以及模板仓库 / Cloudflare Workers / Vercel / Netlify 快速部署入口。

## [0.2.1] - 2026-12-11

阅读细节打磨、构建时文章专属 OG 卡片、无障碍对比度修复与分析钩子增强。

### Added / 新增

- **构建时文章专属 OG 卡片**：通过 `seo.dynamic_og`（默认开启）在构建时使用 `sharp` 为每篇未指定 `cover` 且未加密的文章自动生成 1200×630 森林绿风格分享卡片（`/og/<id>.png`），内置中英文混排换行、分类/标签徽章与字数/阅读时长信息，零无头浏览器依赖。
- **文章顶部 2px 阅读进度条**：新增 `reading.progress` 开关（默认开启），在文章页顶部平滑跟随正文阅读进度，自动尊重 `prefers-reduced-motion`。
- **Markdown 图片图注渲染**：写作时使用 `![说明](地址 "图注文字")` 自动包裹 `<figure><figcaption>`，并配套极简居中图注排版。
- **Cloudflare Web Analytics 支持**：在 `theme.yml` 新增 `analytics.cloudflare_analytics` 配置槽，生产构建下自动注入官方 Beacon 脚本，预览构建继续隔离。
- **默认品牌 OG 卡片**：内置中性 1200×630 `public/img/og-card.png` 作为首页与通用页面的默认社交分享封面。

### Improved & Fixed / 优化与修复

- **暗色模式代码块注释对比度修复**：将暗色 Shiki 代码注释色由 `#6A737D` 提升至 `var(--code-muted)`（`#a0abb7`，WCAG AA 对比度由 `3.04:1` 提升至 `6.32:1`），消除暗色模式下 Axe 对比度告警。
- **代码块文件名标签打磨**：优化 Markdown 代码块文件名栏样式与圆角衔接，配合明暗双色统一展示。

## [0.2.0] - 2026-11-26

Autuswing for Astro 首个公开开源发行版。

### Highlights / 核心亮点

- **Astro 7 静态博客架构**：基于 Astro 7.4 与内容集合构建，支持 `content/posts/` 文章、`content/pages/` 独立页面、`new-post` 短编号模板、草稿隔离与系列文章章节导航。
- **三端响应式阅读布局**：桌面完整侧栏、文章页 72px 迷你导航栏 + 独立停靠目录（带即时悬浮提示气泡）、平板侧栏与移动端顶部导航 + 底部抽屉目录；收起目录或中等屏幕下正文自动居中，跨文章记忆目录开关偏好，短文章（少于 2 个标题）保持完整侧栏。
- **跨浏览器页面转场**：支持原生跨文档 `@view-transition`，并为 Firefox / Gecko 等暂不支持原生跨页转场的浏览器提供轻量 CSS 退场/进场过渡，完整尊重 `prefers-reduced-motion`。
- **双语 YAML 配置**：`src/config/` 下 `site.yml`、`theme.yml`、`environments.yml`、`redirects.yml` 全部提供中英文逐项注释，修改保存即生效。
- **构建时数学公式与阅读工具**：自动检测含公式页面并按需加载本地 KaTeX 0.19.0 样式与字体（0 客户端渲染脚本）；内置静态全文搜索、RSS / Atom / Sitemap、PWA 离线支持与六种可选评论适配器。
- **在线演示与文档**：提供线上演示站 <https://demo.akisenn.com/>、中英文 README 与完整配置指南。
