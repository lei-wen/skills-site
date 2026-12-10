#!/usr/bin/env node
/**
 * 扫描 .skills-cache 中的两个 Skill 仓库，生成 VitePress 页面与导航数据。
 *
 * 生成物：
 *   docs/generated/                        页面（整目录由本脚本管理）
 *   docs/.vitepress/data/skills.json       首页与侧边栏数据
 *
 * 仓库布局兼容：主 SKILL.md 可在仓库根，也可在唯一的一层子目录中。
 * 子 Skill 通过递归查找 skills/ 下的 SKILL.md 得到，并保留多级嵌套关系：
 * 二级子技能目录下若还有 skills/，其中的 SKILL.md 作为三级指南挂在该二级技能下。
 */

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import matter from 'gray-matter'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const CACHE_DIR = path.resolve(ROOT, process.env.SKILLS_CACHE_DIR || '.skills-cache')
const DOCS_DIR = path.join(ROOT, 'docs')
const GENERATED_DIR = path.join(DOCS_DIR, 'generated')
const DATA_DIR = path.join(DOCS_DIR, '.vitepress', 'data')
const DATA_FILE = path.join(DATA_DIR, 'skills.json')

const MARKER = '<!-- 本文件由 scripts/build-content.mjs 自动生成，请勿手动编辑。 -->'
const GENERATED_SENTINEL = '.build-content-generated'
const IGNORED = new Set(['.git', 'node_modules', '.DS_Store'])

const REPOS = [
  {
    dir: 'honghuo-skill',
    fallbackSlug: 'honghuo-skill',
    repoUrl: 'https://github.com/lei-wen/honghuo-skill',
  },
  {
    dir: 'sports-api-skill',
    fallbackSlug: 'sports-api-skill',
    repoUrl: 'https://github.com/lei-wen/sports-api-skill',
  },
]

function isIgnored(name) {
  return IGNORED.has(name) || name.startsWith('.env')
}

function isFile(p) {
  try {
    return fs.statSync(p).isFile()
  } catch {
    return false
  }
}

function toPosix(p) {
  return p.split(path.sep).join('/')
}

function clean(value) {
  if (value === undefined || value === null) return ''
  return String(value).trim()
}

function slugify(value) {
  const slug = clean(value)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug
}

function firstHeading(markdown) {
  const match = markdown.match(/^#\s+(.+?)\s*$/m)
  return match ? match[1].replace(/[*_`]/g, '').trim() : ''
}

function readSkill(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8')
  const parsed = matter(raw)
  const data = parsed.data || {}
  const metadata = data.metadata || {}
  return {
    name: clean(data.name),
    description: clean(data.description),
    displayNameZh: clean(metadata.display_name_zh),
    version: clean(metadata.version),
    title: firstHeading(parsed.content),
    content: parsed.content.trim(),
  }
}

/** 主 SKILL.md 定位：仓库根，或唯一的一层子目录。 */
function findMainSkillDir(repoPath, repoName) {
  const rootSkill = path.join(repoPath, 'SKILL.md')
  if (isFile(rootSkill)) {
    return { dir: repoPath, fileRel: 'SKILL.md' }
  }

  const candidates = fs
    .readdirSync(repoPath, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !isIgnored(entry.name))
    .map((entry) => path.join(repoPath, entry.name))
    .filter((dir) => isFile(path.join(dir, 'SKILL.md')))

  if (candidates.length === 1) {
    return {
      dir: candidates[0],
      fileRel: `${path.basename(candidates[0])}/SKILL.md`,
    }
  }

  if (candidates.length === 0) {
    throw new Error(
      `[${repoName}] 找不到主 SKILL.md：既不在仓库根，也不在任何一层子目录中。`,
    )
  }

  throw new Error(
    `[${repoName}] 一层子目录中有多个 SKILL.md，无法确定主 Skill：` +
      candidates.map((dir) => path.basename(dir)).join(', '),
  )
}

/** 递归收集 skills/ 下的所有 SKILL.md。 */
function findSubSkillFiles(skillsDir, result = []) {
  if (!fs.existsSync(skillsDir)) return result
  const entries = fs.readdirSync(skillsDir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  )
  for (const entry of entries) {
    if (isIgnored(entry.name)) continue
    const fullPath = path.join(skillsDir, entry.name)
    if (entry.isDirectory()) {
      findSubSkillFiles(fullPath, result)
    } else if (entry.isFile() && entry.name === 'SKILL.md') {
      result.push(fullPath)
    }
  }
  return result
}

function sortBySlug(list) {
  list.sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
  for (const item of list) sortBySlug(item.children)
}

/**
 * 收集仓库内全部子 Skill，并按目录层级还原父子关系。
 * 返回扁平节点列表（按层级深度优先排列）与顶层节点列表。
 */
function collectSubSkills(repoPath, mainDir) {
  const files = findSubSkillFiles(path.join(mainDir, 'skills'))

  const nodes = files.map((filePath) => {
    const fileRel = toPosix(path.relative(repoPath, filePath))
    const parsed = readSkill(filePath)
    const absDir = path.dirname(filePath)
    const dirName = path.basename(absDir)
    const name = parsed.name || dirName
    return {
      fileRel,
      absDir,
      name,
      slug: slugify(name) || slugify(dirName),
      title: parsed.title || parsed.displayNameZh || name,
      displayNameZh: parsed.displayNameZh || parsed.title || name,
      description: parsed.description,
      version: parsed.version,
      content: parsed.content,
      children: [],
      parent: null,
      depth: 0,
    }
  })

  const byDir = new Map(nodes.map((node) => [node.absDir, node]))
  const roots = []

  for (const node of nodes) {
    let parent = null
    let cur = path.dirname(node.absDir)
    while (cur.length > mainDir.length && cur !== mainDir) {
      if (byDir.has(cur)) {
        parent = byDir.get(cur)
        break
      }
      cur = path.dirname(cur)
    }
    if (parent) {
      parent.children.push(node)
      node.parent = parent
    } else {
      roots.push(node)
    }
  }

  const assignDepth = (list, depth) => {
    for (const node of list) {
      node.depth = depth
      assignDepth(node.children, depth + 1)
    }
  }
  assignDepth(roots, 1)
  sortBySlug(roots)

  const flat = []
  const flatten = (list) => {
    for (const node of list) {
      flat.push(node)
      flatten(node.children)
    }
  }
  flatten(roots)

  return { roots, flat }
}

function gitBranch(repoPath) {
  try {
    return execFileSync('git', ['-C', repoPath, 'symbolic-ref', '--short', '-q', 'HEAD'], {
      encoding: 'utf8',
    }).trim()
  } catch {
    return 'master'
  }
}

/**
 * 把 markdown 中的相对链接改写到本站页面；站外文件（references/、scripts/ 等）
 * 指向 GitHub 对应路径，避免 VitePress 死链。
 */
function rewriteRelativeLinks(content, ctx) {
  return content.replace(
    /(!?)\[([^\]]*)\]\(([^)\s]+)(\s+"[^"]*")?\)/g,
    (whole, bang, text, destination, title = '') => {
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(destination)) return whole
      if (bang === '!') return whole

      const hashIndex = destination.indexOf('#')
      const fragment = hashIndex >= 0 ? destination.slice(hashIndex) : ''
      const withoutHash = hashIndex >= 0 ? destination.slice(0, hashIndex) : destination
      const queryIndex = withoutHash.indexOf('?')
      const rawPath = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash
      if (!rawPath) return whole

      let decoded = rawPath
      try {
        decoded = decodeURI(rawPath)
      } catch {
        /* 保留原样 */
      }

      const resolved = path.posix.normalize(
        path.posix.join(path.posix.dirname(ctx.fileRel), decoded),
      )
      const route = ctx.routes.get(resolved)
      if (route) {
        return `${bang}[${text}](${route}${fragment}${title})`
      }

      const githubUrl = `${ctx.repoUrl}/blob/${ctx.branch}/${resolved}${fragment}`
      return `${bang}[${text}](${githubUrl}${title})`
    },
  )
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function yamlString(value) {
  return JSON.stringify(value)
}

function childLabel(node) {
  return node.displayNameZh === node.name
    ? node.name
    : `${node.displayNameZh}（${node.name}）`
}

function renderChildList(children) {
  if (children.length === 0) return '_暂无子 Skill。_'
  return children
    .map((child) => {
      const description = child.description ? `：${child.description}` : ''
      const nested =
        child.children.length > 0 ? `（含 ${child.children.length} 个下级 Skill）` : ''
      return `- [${childLabel(child)}](${child.link})${description}${nested}`
    })
    .join('\n')
}

function buildRepo(repo) {
  const repoPath = path.join(CACHE_DIR, repo.dir)
  if (!fs.existsSync(repoPath)) {
    throw new Error(
      `找不到仓库目录 ${repoPath}。请先运行 npm run fetch（或 bash scripts/fetch-skills.sh）。`,
    )
  }

  const branch = gitBranch(repoPath)
  const main = findMainSkillDir(repoPath, repo.dir)
  const mainData = readSkill(path.join(repoPath, main.fileRel))

  const slug =
    slugify(mainData.name) || slugify(repo.fallbackSlug) || slugify(repo.dir)
  const displayNameZh = mainData.displayNameZh || mainData.name || repo.dir
  const version = mainData.version || '未标注'
  const mainRoute = `/skills/${slug}/`

  const { roots, flat } = collectSubSkills(repoPath, main.dir)

  // 同一仓库内 slug 必须唯一，否则页面会互相覆盖。
  const seen = new Set()
  for (const node of flat) {
    if (seen.has(node.slug)) throw new Error(`[${repo.dir}] 子 Skill slug 重复：${node.slug}`)
    seen.add(node.slug)
    node.link = `/skills/${slug}/${node.slug}.html`
    node.parentSlug = node.parent ? node.parent.slug : null
  }

  const routes = new Map()
  routes.set(main.fileRel, mainRoute)
  for (const node of flat) routes.set(node.fileRel, node.link)

  const linkCtx = { routes, repoUrl: repo.repoUrl, branch }

  const mainBody = rewriteRelativeLinks(mainData.content, {
    ...linkCtx,
    fileRel: main.fileRel,
  })

  const mainPage = `---
title: ${yamlString(displayNameZh)}
description: ${yamlString(mainData.description)}
---

${MARKER}

[← 返回首页](/)

${mainBody}

## 子 Skill

${renderChildList(roots)}
`
  const pages = [{ route: `${slug}/index.md`, content: mainPage }]

  const renderNode = (node) => {
    const body = rewriteRelativeLinks(node.content, {
      ...linkCtx,
      fileRel: node.fileRel,
    })
    const backRoute = node.parent ? node.parent.link : mainRoute
    const backLabel = node.parent ? node.parent.displayNameZh : displayNameZh
    const childrenSection =
      node.children.length > 0
        ? `\n## 子 Skill\n\n${renderChildList(node.children)}\n`
        : ''

    pages.push({
      route: `${slug}/${node.slug}.md`,
      content: `---
title: ${yamlString(node.title)}
description: ${yamlString(node.description)}
---

${MARKER}

[← 返回 ${backLabel}](${backRoute})

${body}
${childrenSection}`,
    })

    for (const child of node.children) renderNode(child)
  }

  for (const node of roots) renderNode(node)

  const treeNode = (node) => ({
    slug: node.slug,
    name: node.name,
    title: node.title,
    displayNameZh: node.displayNameZh,
    description: node.description,
    file: node.fileRel,
    link: node.link,
    depth: node.depth,
    children: node.children.map(treeNode),
  })

  const skill = {
    slug,
    name: mainData.name || slug,
    displayNameZh,
    description: mainData.description,
    version,
    repo: repo.dir,
    repoUrl: repo.repoUrl,
    branch,
    mainFile: main.fileRel,
    subSkills: flat.map((node) => ({
      slug: node.slug,
      name: node.name,
      title: node.title,
      displayNameZh: node.displayNameZh,
      description: node.description,
      file: node.fileRel,
      link: node.link,
      depth: node.depth,
      parentSlug: node.parentSlug,
      childrenCount: node.children.length,
    })),
    tree: roots.map(treeNode),
  }

  return { skill, pages, repoPath }
}

function renderHome(skills, totalSubSkills) {
  const cards = skills
    .map(
      (skill) => `<a class="skill-card" href="./skills/${escapeHtml(skill.slug)}/">
  <div class="skill-card__head">
    <h2>${escapeHtml(skill.displayNameZh)}</h2>
    <span class="skill-card__version">v${escapeHtml(skill.version)}</span>
  </div>
  <p class="skill-card__desc">${escapeHtml(skill.description)}</p>
  <div class="skill-card__meta">
    <span>${skill.subSkills.length} 个子 Skill</span>
    <span class="skill-card__link">查看详情 →</span>
  </div>
</a>`,
    )
    .join('\n')

  const repoLinks = skills
    .map(
      (skill) =>
        `<a href="${escapeHtml(skill.repoUrl)}" target="_blank" rel="noreferrer">${escapeHtml(skill.repo)}</a>`,
    )
    .join(' 与 ')

  return `---
layout: page
title: 红火 Skill 文档
description: 红火数据 Skill 与接口指南汇总
---

${MARKER}

<div class="home-hero">
  <h1>红火 Skill 文档</h1>
  <p>汇总 ${skills.length} 个 Skill 仓库、${totalSubSkills} 个子 Skill 的接口说明与调用指南。</p>
</div>

<div class="skill-grid">
${cards}
</div>

<div class="home-note">
  <p>数据来自公开仓库 ${repoLinks}，页面由 <code>scripts/build-content.mjs</code> 自动生成。</p>
</div>
`
}

function prepareGeneratedDir() {
  if (fs.existsSync(GENERATED_DIR)) {
    const entries = fs.readdirSync(GENERATED_DIR)
    const isOurs = fs.existsSync(path.join(GENERATED_DIR, GENERATED_SENTINEL))
    if (entries.length > 0 && !isOurs) {
      throw new Error(
        `${GENERATED_DIR} 已存在且不是本脚本生成。为避免覆盖手写文件，请先确认并移除该目录。`,
      )
    }
    fs.rmSync(GENERATED_DIR, { recursive: true, force: true })
  }
  fs.mkdirSync(GENERATED_DIR, { recursive: true })
  fs.writeFileSync(path.join(GENERATED_DIR, GENERATED_SENTINEL), `${MARKER}\n`)
}

function writePage(route, content) {
  const filePath = path.join(GENERATED_DIR, route)
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, content)
}

function main() {
  console.log(`[content] 扫描目录：${CACHE_DIR}`)

  const repos = REPOS.map((repo) => buildRepo(repo))
  const skills = repos.map((item) => item.skill)
  const totalSubSkills = skills.reduce((sum, skill) => sum + skill.subSkills.length, 0)

  prepareGeneratedDir()
  writePage('index.md', renderHome(skills, totalSubSkills))

  for (const { pages } of repos) {
    for (const page of pages) writePage(path.join('skills', page.route), page.content)
  }

  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.writeFileSync(
    DATA_FILE,
    `${JSON.stringify({ skills, totalSubSkills }, null, 2)}\n`,
  )

  for (const skill of skills) {
    const nested = skill.subSkills.filter((sub) => sub.depth > 1).length
    console.log(
      `[content] ${skill.displayNameZh} (${skill.slug}) v${skill.version}：` +
        `${skill.subSkills.length} 个子 Skill` +
        (nested > 0 ? `（含 ${nested} 个三级及以下 Skill）` : ''),
    )
  }
  console.log(
    `[content] 完成：${skills.length} 个 Skill，${totalSubSkills} 个子 Skill。输出 ${path.relative(ROOT, GENERATED_DIR)}/ 与 ${path.relative(ROOT, DATA_FILE)}`,
  )
}

try {
  main()
} catch (error) {
  console.error(`[content] 失败：${error.message}`)
  process.exitCode = 1
}
