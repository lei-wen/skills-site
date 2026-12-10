import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitepress'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dataFile = path.join(__dirname, 'data', 'skills.json')

let skills = []
try {
  skills = JSON.parse(fs.readFileSync(dataFile, 'utf8')).skills || []
} catch {
  // 首次运行前数据尚未生成；docs:dev / docs:build 会先执行 build-content。
}

/** 把 Skill 树转成侧边栏项；有下级的节点折叠为分组，保持多级嵌套。 */
function sidebarNode(node) {
  const text = node.title || node.displayNameZh || node.name
  if (!node.children || node.children.length === 0) {
    return { text, link: node.link }
  }
  return {
    text,
    link: node.link,
    collapsed: true,
    items: node.children.map(sidebarNode),
  }
}

/** 兼容旧数据：没有 tree 时退回扁平子 Skill 列表。 */
function skillTree(skill) {
  if (Array.isArray(skill.tree)) return skill.tree
  return skill.subSkills.map((sub) => ({ ...sub, children: [] }))
}

const sidebar = Object.fromEntries(
  skills.map((skill) => [
    `/skills/${skill.slug}/`,
    [
      {
        text: skill.displayNameZh,
        items: [
          { text: '概览', link: `/skills/${skill.slug}/` },
          ...skillTree(skill).map(sidebarNode),
        ],
      },
    ],
  ]),
)

/** 给生成页面附加纯展示用 class，便于按 Skill 主题着色。 */
function resolvePageClass(relativePath) {
  const rel = (relativePath || '').replace(/\\/g, '/')
  if (rel === 'index.md') return 'home-page'
  const match = rel.match(/^skills\/([^/]+)\/(.+)$/)
  if (!match) return ''
  const [, slug, file] = match
  if (file === 'index.md') return `skill-page skill-theme--${slug}`
  if (file.endsWith('.md')) return `sub-skill-page skill-theme--${slug}`
  return ''
}

export default defineConfig({
  appearance: 'dark',
  lang: 'zh-CN',
  title: '红火 Skill 文档',
  description: '红火数据 Skill 仓库与子 Skill 的接口说明、参数与调用示例。',
  srcDir: 'generated',
  // GitHub Pages 项目站点通过 BASE_PATH=/<仓库名>/ 注入；本地默认根路径。
  base: process.env.BASE_PATH || '/',
  head: [['meta', { name: 'theme-color', content: '#b42318' }]],
  markdown: {
    lineNumbers: true,
  },
  transformPageData(pageData) {
    const pageClass = resolvePageClass(pageData.relativePath)
    if (!pageClass) return
    pageData.frontmatter.pageClass = [pageData.frontmatter.pageClass, pageClass]
      .filter(Boolean)
      .join(' ')
  },
  themeConfig: {
    nav: [
      { text: '首页', link: '/' },
      { text: 'GitHub', link: 'https://github.com/lei-wen' },
    ],
    sidebar,
    outline: { label: '本页目录', level: [2, 3] },
    docFooter: { prev: '上一篇', next: '下一篇' },
    lastUpdated: { text: '最后更新' },
    returnToTopLabel: '回到顶部',
    sidebarMenuLabel: '菜单',
    darkModeSwitchLabel: '外观',
    lightModeSwitchTitle: '切换到浅色模式',
    darkModeSwitchTitle: '切换到深色模式',
    search: {
      provider: 'local',
      options: {
        translations: {
          button: {
            buttonText: '搜索文档',
            buttonAriaLabel: '搜索文档',
          },
          modal: {
            noResultsText: '没有找到相关内容',
            resetButtonTitle: '清除查询条件',
            footer: {
              selectText: '选择',
              navigateText: '切换',
              closeText: '关闭',
            },
          },
        },
      },
    },
    footer: {
      message: '内容由 Skill 仓库中的 SKILL.md 自动生成',
      copyright: '红火数据 Skill 文档',
    },
  },
})
