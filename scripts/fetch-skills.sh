#!/usr/bin/env bash
set -euo pipefail

# 将三个 Skill 仓库浅克隆到 SKILLS_CACHE_DIR（默认 .skills-cache）。
# 已存在的仓库直接跳过，避免每次构建重复下载。

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CACHE_DIR="${SKILLS_CACHE_DIR:-$ROOT/.skills-cache}"

REPOS=(
  "mcn_api_skill"
  "mcn-provider-stats-skill"
  "sports-api-skill"
)

mkdir -p "$CACHE_DIR"

for repo in "${REPOS[@]}"; do
  dest="$CACHE_DIR/$repo"
  if [ -d "$dest/.git" ]; then
    echo "[skip] $repo 已存在于 $dest"
    continue
  fi
  echo "[clone] https://github.com/lei-wen/$repo.git -> $dest"
  git clone --depth 1 "https://github.com/lei-wen/$repo.git" "$dest"
done

echo "[done] Skill 仓库已就绪：$CACHE_DIR"
