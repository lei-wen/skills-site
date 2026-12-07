<script setup>
import { computed } from 'vue'

const props = defineProps({
  skills: { type: Array, default: () => [] },
  total: { type: Number, default: 0 },
})

const repoCount = computed(() => props.skills.length)
</script>

<template>
  <section class="home-hero-custom" aria-labelledby="home-hero-title">
    <div class="hh-orb hh-orb--1" aria-hidden="true" />
    <div class="hh-orb hh-orb--2" aria-hidden="true" />
    <div class="hh-orb hh-orb--3" aria-hidden="true" />

    <div class="hh-inner">
      <p class="hh-eyebrow">
        <span class="hh-dot" aria-hidden="true" />
        Agent Skills · Data API
      </p>

      <h1 id="home-hero-title" class="hh-title">
        红火 <span>Skill</span> 文档
      </h1>

      <p class="hh-sub">
        把粉丝经济、服务商与体育赛事数据接口，收进一份可搜索、可跳转的开发者手册。
      </p>

      <div class="hh-stats">
        <div class="hh-stat">
          <strong>{{ repoCount }}</strong>
          <span>个 Skill</span>
        </div>
        <div class="hh-stat">
          <strong>{{ total }}</strong>
          <span>个子 Skill</span>
        </div>
        <div class="hh-stat hh-stat--meta">
          <strong>100%</strong>
          <span>由 SKILL.md 自动生成</span>
        </div>
      </div>

      <p class="hh-hint">
        数据来源：
        <a href="https://github.com/lei-wen" target="_blank" rel="noreferrer">GitHub · lei-wen</a>
      </p>
    </div>
  </section>
</template>
