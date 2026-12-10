<script setup>
import { computed } from 'vue'

const props = defineProps({
  skill: { type: Object, required: true },
  sub: { type: Object, default: null },
})

const isSub = computed(() => Boolean(props.sub))
const description = computed(() =>
  isSub.value ? props.sub.description : props.skill.description,
)
</script>

<template>
  <section
    class="skill-banner"
    :class="[`skill-theme--${skill.slug}`, { 'skill-banner--sub': isSub }]"
    aria-label="Skill 信息"
  >
    <div class="skill-banner__glow" aria-hidden="true" />
    <span class="skill-banner__watermark" aria-hidden="true">{{ skill.displayNameZh }}</span>

    <div class="skill-banner__main">
      <span class="skill-banner__icon" aria-hidden="true" />
      <div class="skill-banner__text">
        <p class="skill-banner__eyebrow">
          <span>{{ isSub ? 'Sub Skill' : 'Skill Overview' }}</span>
          <span class="skill-banner__sep">/</span>
          <span>{{ isSub ? sub.name : skill.name }}</span>
        </p>
        <p class="skill-banner__desc">{{ description }}</p>
      </div>
    </div>

    <div class="skill-banner__meta">
      <span class="skill-chip">v{{ skill.version }}</span>
      <span class="skill-chip">{{ skill.subSkills.length }} 个子 Skill</span>
      <a class="skill-chip skill-chip--link" :href="skill.repoUrl" target="_blank" rel="noreferrer">
        GitHub <span aria-hidden="true">↗</span>
      </a>
    </div>
  </section>
</template>
