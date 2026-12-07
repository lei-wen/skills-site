#!/usr/bin/env node
/**
 * 扫描 .skills-cache 中的三个 Skill 仓库，生成 VitePress 页面与导航数据。
 *
 * 生成物：
 *   docs/generated/                        页面（整目录由本脚本管理）
 *   docs/.vitepress/data/skills.json       首页与侧边栏数据
 *
 * 仓库布局兼容：主 SKILL.md 可在仓库根，也可在唯一的一层子目录中。
 * 子 Skill 通过递归查找 skills/ 下的 SKILL.md 得到。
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
    dir: 'mcn_api_skill',
    fallbackSlug: 'mcn-api-skill',
    repoUrl: 'https://github.com/lei-wen/mcn_api_skill',
  },
  {
    dir: 'mcn-provider-stats-skill',
    fallbackSlug: 'mcn-provider-stats-skill',
    repoUrl: 'https://github.com/lei-wen/mcn-provider-stats-skill',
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

  const subFiles = findSubSkillFiles(path.join(main.dir, 'skills'))
  const subs = subFiles.map((filePath) => {
    const fileRel = toPosix(path.relative(repoPath, filePath))
    const parsed = readSkill(filePath)
    const name = parsed.name || path.basename(path.dirname(filePath))
    return {
      fileRel,
      ...parsed,
      name,
      slug: slugify(name) || slugify(path.basename(path.dirname(filePath))),
      displayNameZh: parsed.displayNameZh || parsed.title || name,
      title: parsed.title || parsed.displayNameZh || name,
    }
  })

  // 同一仓库内 slug 必须唯一，否则页面会互相覆盖。
  const seen = new Set()
  for (const sub of subs) {
    if (seen.has(sub.slug)) throw new Error(`[${repo.dir}] 子 Skill slug 重复：${sub.slug}`)
    seen.add(sub.slug)
  }

  const routes = new Map()
  routes.set(main.fileRel, `/skills/${slug}/`)
  for (const sub of subs) routes.set(sub.fileRel, `/skills/${slug}/${sub.slug}.html`)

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
    subSkills: subs.map((sub) => ({
      slug: sub.slug,
      name: sub.name,
      title: sub.title,
      displayNameZh: sub.displayNameZh,
      description: sub.description,
      file: sub.fileRel,
      link: `/skills/${slug}/${sub.slug}.html`,
    })),
  }

  const mainRoute = `/skills/${slug}/`
  const mainBody = rewriteRelativeLinks(mainData.content, {
    fileRel: main.fileRel,
    routes,
    repoUrl: repo.repoUrl,
    branch,
  })

  const subList =
    subs.length === 0
      ? '_暂无子 Skill。_'
      : subs
          .map((sub) => {
            const label = sub.displayNameZh === sub.name ? sub.name : `${sub.displayNameZh}（${sub.name}）`
            const description = sub.description ? `：${sub.description}` : ''
            return `- [${label}](/skills/${slug}/${sub.slug}.html)${description}`
          })
          .join('\n')

  const mainPage = `---
title: ${yamlString(displayNameZh)}
description: ${yamlString(mainData.description)}
---

${MARKER}

[← 返回首页](/)

${mainBody}

## 子 Skill

${subList}
`
  const pages = [{ route: `${slug}/index.md`, content: mainPage }]

  for (const sub of subs) {
    const body = rewriteRelativeLinks(sub.content, {
      fileRel: sub.fileRel,
      routes,
      repoUrl: repo.repoUrl,
      branch,
    })
    pages.push({
      route: `${slug}/${sub.slug}.md`,
      content: `---
title: ${yamlString(sub.title)}
description: ${yamlString(sub.description)}
---

${MARKER}

[← 返回 ${displayNameZh}](${mainRoute})

${body}
`,
    })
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
  <p>数据来自以下公开仓库，页面由 <code>scripts/build-content.mjs</code> 自动生成。</p>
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
    console.log(
      `[content] ${skill.displayNameZh} (${skill.slug}) v${skill.version}：${skill.subSkills.length} 个子 Skill`,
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
