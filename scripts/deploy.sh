#!/bin/bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
CONTENT_DIR="${BLOG_CONTENT_DIR:-$HOME/blog-content}"
CF_PAGES_PROJECT="${CF_PAGES_PROJECT:-notes-site-4x9k}"
CF_PAGES_BRANCH="${CF_PAGES_BRANCH:-main}"
SITE_URL="${SITE_URL:-https://genghaoqi.com}"

DRY_RUN=false
FORCE_DEPLOY=false
for arg in "$@"; do
  if [ "$arg" = "--dry-run" ] || [ "$arg" = "-n" ]; then
    DRY_RUN=true
    echo "=== 预演模式（不会实际修改线上站点或远程备份） ==="
  elif [ "$arg" = "--force" ]; then
    FORCE_DEPLOY=true
  fi
done

resolve_wrangler() {
  if command -v wrangler >/dev/null 2>&1; then
    command -v wrangler
  elif [ -x "$HOME/.bun/bin/wrangler" ]; then
    echo "$HOME/.bun/bin/wrangler"
  else
    return 1
  fi
}

BRANCH="$(git -C "$PROJECT_DIR" rev-parse --abbrev-ref HEAD 2>/dev/null || echo main)"
CONTENT_BRANCH="$(git -C "$CONTENT_DIR" rev-parse --abbrev-ref HEAD 2>/dev/null || echo main)"
if [ "$DRY_RUN" != "true" ] && [ "$FORCE_DEPLOY" != "true" ]; then
  if [ "$BRANCH" != "main" ]; then
    echo "当前处于分支 [$BRANCH]，为防止误发未合并代码已停止。请合并到 main 后再部署（或传 --force）。" >&2
    exit 1
  fi
  if [ -n "$(git -C "$PROJECT_DIR" status --porcelain 2>/dev/null)" ]; then
    echo "工作区存在未提交改动，已停止部署。请先提交后再部署（或传 --force）。" >&2
    exit 1
  fi
  if [ "$CONTENT_BRANCH" != "main" ]; then
    echo "内容库 $CONTENT_DIR 当前处于分支 [$CONTENT_BRANCH]，已停止部署。请先切回 main 分支（或传 --force）。" >&2
    exit 1
  fi
fi

WRANGLER_BIN="$(resolve_wrangler || true)"
if [ -z "$WRANGLER_BIN" ]; then
  echo "找不到 wrangler CLI，请先安装（bun add -g wrangler）并执行 wrangler login。" >&2
  exit 1
fi

echo "1/3 同步笔记内容并执行 Astro 静态构建..."
cd "$PROJECT_DIR"
npm run build

if [ "$DRY_RUN" = "true" ]; then
  DIST_FILES="$(find "$PROJECT_DIR/dist" -type f | wc -l | tr -d ' ')"
  echo "2/3 [预演] 将发布 $DIST_FILES 个静态文件到 Cloudflare Pages 项目 [$CF_PAGES_PROJECT] (branch=$CF_PAGES_BRANCH)"
  echo "3/3 [预演] 将推送内容库 $CONTENT_DIR ($CONTENT_BRANCH) 到私有 GitHub 远端 origin"
  echo "预演结束，未修改线上文件。"
  exit 0
fi

echo "2/3 发布静态构建产物 dist/ 到 Cloudflare Pages ($CF_PAGES_PROJECT)..."
WRANGLER_HIDE_BANNER=true "$WRANGLER_BIN" pages deploy "$PROJECT_DIR/dist" \
  --project-name="$CF_PAGES_PROJECT" \
  --branch="$CF_PAGES_BRANCH" \
  --commit-dirty=true

echo "3/3 同步原始内容库到私有 GitHub 备份仓库..."
if git -C "$CONTENT_DIR" remote get-url origin >/dev/null 2>&1; then
  if ! git -C "$CONTENT_DIR" push origin "$CONTENT_BRANCH"; then
    echo "提示：博客已成功上线，但内容库备份推送失败，请稍后手动执行：git -C \"$CONTENT_DIR\" push origin $CONTENT_BRANCH" >&2
  fi
  if [ -n "$(git -C "$CONTENT_DIR" status --porcelain 2>/dev/null)" ]; then
    echo "提示：$CONTENT_DIR 中存在尚未提交的本地修改/草稿，如需纳入云端 Git 备份请记得 commit。"
  fi
else
  echo "提示：$CONTENT_DIR 未配置 origin 远端，已跳过云端 Git 备份。"
fi

echo "新版博客已发布上线：$SITE_URL"
