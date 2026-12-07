<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import DefaultTheme from 'vitepress/theme'
import { useData, useRoute } from 'vitepress'
import skillsData from '../data/skills.json'
import HomeHero from './components/HomeHero.vue'
import SkillBanner from './components/SkillBanner.vue'

const route = useRoute()
const { site } = useData()
const skills = skillsData.skills ?? []
const totalSubSkills = skillsData.totalSubSkills ?? 0

/** GitHub Pages 部署时 route.path 会带 base 前缀（如 /skills-site/），先剥离。 */
function stripBase(pathname, base) {
  if (!base || base === '/') return pathname
  const prefix = base.endsWith('/') ? base.slice(0, -1) : base
  if (pathname === prefix) return '/'
  if (pathname.startsWith(`${prefix}/`)) return pathname.slice(prefix.length)
  return pathname
}

const currentPath = computed(() => stripBase(route.path, site.value.base))

const isHome = computed(() => {
  const path = currentPath.value
  return path === '/' || path === '/index.html'
})

const current = computed(() => {
  const parts = currentPath.value.split('/').filter(Boolean)
  if (parts[0] !== 'skills' || !parts[1]) return null
  const skill = skills.find((item) => item.slug === parts[1])
  if (!skill) return null

  const file = parts[2] ?? ''
  const subSlug = file.replace(/\.html$/, '')
  const sub =
    subSlug && subSlug !== 'index'
      ? skill.subSkills.find((item) => item.slug === subSlug) ?? null
      : null

  return { skill, sub }
})

const progress = ref(0)
let frame = 0
let transitionTimer = 0
let unwatchRoute = () => {}

function updateProgress() {
  frame = 0
  const doc = document.documentElement
  const max = doc.scrollHeight - window.innerHeight
  progress.value = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0
}

function handleScroll() {
  if (!frame) frame = window.requestAnimationFrame(updateProgress)
}

/**
 * 把生成器输出的「链接：描述」子 Skill 列表增强为标题 + 描述的卡片结构。
 * 只调整展示，不增删任何内容；无 JS 时原列表仍完整可读。
 */
function enhanceSubSkillLists() {
  document
    .querySelectorAll('.skill-page .vp-doc ul > li')
    .forEach((item) => {
      if (item.dataset.enhanced === 'true') return
      const link = item.querySelector(':scope > a')
      if (!link || !(link.getAttribute('href') || '').includes('/skills/')) return

      let text = ''
      let node = link.nextSibling
      while (node) {
        text += node.textContent || ''
        node = node.nextSibling
      }
      text = text.replace(/^[\s：:]+/, '').trim()

      while (link.nextSibling) link.nextSibling.remove()
      link.classList.add('sub-skill-link')

      if (text) {
        const desc = document.createElement('span')
        desc.className = 'sub-skill-desc'
        desc.textContent = text
        item.appendChild(desc)
      }

      item.dataset.enhanced = 'true'
    })
}

onMounted(() => {
  window.addEventListener('scroll', handleScroll, { passive: true })
  updateProgress()
  enhanceSubSkillLists()

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  unwatchRoute = watch(
    () => route.path,
    () => {
      updateProgress()
      nextTick(enhanceSubSkillLists)
      if (reduceMotion.matches) return

      const root = document.documentElement
      root.classList.remove('is-route-changing')
      // 强制重排，让同一动画在连续跳转时重新播放。
      void root.offsetWidth
      root.classList.add('is-route-changing')
      window.clearTimeout(transitionTimer)
      transitionTimer = window.setTimeout(() => {
        root.classList.remove('is-route-changing')
      }, 600)
    },
  )
})

onUnmounted(() => {
  window.removeEventListener('scroll', handleScroll)
  window.cancelAnimationFrame(frame)
  window.clearTimeout(transitionTimer)
  document.documentElement.classList.remove('is-route-changing')
  unwatchRoute()
})
</script>

<template>
  <DefaultTheme.Layout>
    <template #layout-top>
      <div
        class="scroll-progress"
        :style="{ transform: `scaleX(${progress})` }"
        aria-hidden="true"
      />
    </template>

    <template #page-top>
      <HomeHero v-if="isHome" :skills="skills" :total="totalSubSkills" />
    </template>

    <template #doc-before>
      <SkillBanner v-if="current" :skill="current.skill" :sub="current.sub" />
    </template>
  </DefaultTheme.Layout>
</template>
