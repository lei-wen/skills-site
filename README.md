# 红火 Skill 文档站

用 VitePress 构建的静态文档站，汇总以下两个 Skill 仓库及其全部子 Skill（含多级子 Skill）：

| 仓库 | 展示名 | 子 Skill |
|---|---|---|
| [honghuo-skill](https://github.com/lei-wen/honghuo-skill) | 红火数据查询 | 4 个二级子技能 + 6 个三级接口指南 |
| [sports-api-skill](https://github.com/lei-wen/sports-api-skill) | 红火体育赛事数据 | 59 个子 Skill |

站点包含首页卡片、每个 Skill 的总览页、每个子 Skill 的完整 `SKILL.md` 页面（多级子 Skill 在侧边栏按层级折叠展示），以及基于本地索引的中文全文搜索。

## 环境要求

- Node.js 20 或更高版本（CI 使用 Node 22 LTS）
- npm
- git 与访问 GitHub 的网络

## 本地开发

```bash
npm install
npm run docs:dev
```

`docs:dev` 会依次执行：

1. `npm run fetch`：把两个仓库浅克隆到 `.skills-cache/`（已存在则跳过）。
2. `npm run build:content`：扫描仓库，生成页面与导航数据。
3. `vitepress dev docs`：启动开发服务器（默认 http://localhost:5173/）。

## 构建与预览

```bash
npm run docs:build     # fetch + 生成内容 + 构建静态站
npm run docs:preview   # 本地预览构建产物
```

构建结果位于 `docs/.vitepress/dist/`。

只重新生成内容、不启动 VitePress 时：

```bash
npm run build:content
```

## 目录结构

```
.
├── .github/workflows/deploy.yml   # GitHub Pages 部署
├── docs/
│   ├── .vitepress/
│   │   ├── config.mjs             # 站点、侧边栏、本地搜索配置
│   │   ├── data/skills.json       # 生成：首页与侧边栏数据
│   │   └── theme/                 # 默认主题扩展与首页卡片样式
│   └── generated/                 # 生成：全部页面（不提交）
├── scripts/
│   ├── build-content.mjs          # 内容生成器
│   └── fetch-skills.sh            # 浅克隆两个 Skill 仓库
└── package.json
```

`docs/generated/`、`docs/.vitepress/data/`、`.skills-cache/`、`node_modules/` 与构建产物均已加入 `.gitignore`。

生成器只会重建 `docs/generated/`，并在覆盖前检查该目录是否由本脚本创建，不会覆盖手写文件。站点源码（配置、主题、脚本）均为手写文件。

## 内容生成规则

`scripts/build-content.mjs` 读取环境变量 `SKILLS_CACHE_DIR`，默认为项目根目录下的 `.skills-cache`。对每个仓库：

- 在仓库根或**唯一的一层子目录**中定位主 `SKILL.md`，兼容两种仓库布局。
- 解析 frontmatter 的 `name`、`description`、`metadata.display_name_zh`、`metadata.version`。
- 递归查找 `skills/**/SKILL.md` 作为子 Skill，并按目录层级还原父子关系：二级子技能目录下若还有 `skills/`，其中的 `SKILL.md` 作为三级指南挂在该二级技能下。
- 跳过 `.git`、`node_modules`、`.env*`、`.DS_Store`。
- 把 `SKILL.md` 中的相对链接改写为站内页面链接；指向 `references/` 等仓库文件的链接改写为对应 GitHub 页面，避免死链。
- 生成 `docs/generated/index.md`、`docs/generated/skills/<skill>/index.md`、每个子 Skill 的 `docs/generated/skills/<skill>/<sub-skill>.md` 和 `docs/.vitepress/data/skills.json`（含扁平 `subSkills` 与嵌套 `tree`）。
- 输出不含时间戳，重复构建结果一致。

不要修改或删除 `~/.agents/skills` 下的内容；本项目的全部数据只来自 `.skills-cache/` 中的克隆。

## 部署到 GitHub Pages

工作流 `.github/workflows/deploy.yml` 在以下时机运行：

- push 到 `main`
- 在 Actions 页面手动触发（`workflow_dispatch`）

流程为：checkout → setup-node 22 → `npm ci` → `npm run fetch` → `npm run docs:build` → `actions/upload-pages-artifact` → `actions/deploy-pages`。工作流已声明 `pages: write`、`id-token: write` 权限，并使用 `concurrency: pages` 防止重复发布。

首次部署前，需要在仓库中开启 Pages：

1. 打开仓库 **Settings → Pages**。
2. **Build and deployment → Source** 选择 **GitHub Actions**。
3. push 到 `main` 或在 Actions 中手动运行工作流。

项目站点会自动使用 `BASE_PATH=/<仓库名>/` 构建（工作流中由 `github.event.repository.name` 注入）；本地构建默认使用根路径 `/`。如需自定义，可手动设置：

```bash
BASE_PATH=/my-base/ npm run docs:build
```
