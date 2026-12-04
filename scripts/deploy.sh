#!/bin/bash
set -e

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
CONTENT_DIR="${BLOG_CONTENT_DIR:-$HOME/blog-content}"
REMOTE="root@191.223.217.242"
KEY="$HOME/.ssh/dmit_key"
PORT=22022

DRY_RUN_FLAG=()
FORCE_DEPLOY=false
for arg in "$@"; do
  if [ "$arg" = "--dry-run" ] || [ "$arg" = "-n" ]; then
    DRY_RUN_FLAG=(--dry-run)
    echo "=== 预演模式（不会实际修改服务器） ==="
  elif [ "$arg" = "--force" ]; then
    FORCE_DEPLOY=true
  fi
done

BRANCH="$(git -C "$PROJECT_DIR" rev-parse --abbrev-ref HEAD 2>/dev/null || echo main)"
if [ "${#DRY_RUN_FLAG[@]}" -eq 0 ] && [ "$FORCE_DEPLOY" != "true" ]; then
  if [ "$BRANCH" != "main" ]; then
    echo "当前处于分支 [$BRANCH]，为防止误发未合并代码已停止。请合并到 main 后再部署（或传 --force）。" >&2
    exit 1
  fi
  if [ -n "$(git -C "$PROJECT_DIR" status --porcelain 2>/dev/null)" ]; then
    echo "工作区存在未提交改动，已停止部署。请先提交后再部署（或传 --force）。" >&2
    exit 1
  fi
  CONTENT_BRANCH="$(git -C "$CONTENT_DIR" rev-parse --abbrev-ref HEAD 2>/dev/null || echo main)"
  if [ "$CONTENT_BRANCH" != "main" ]; then
    echo "内容库 $CONTENT_DIR 当前处于分支 [$CONTENT_BRANCH]，已停止部署。请先切回 main 分支（或传 --force）。" >&2
    exit 1
  fi
fi

echo "1/3 同步笔记内容并执行 Astro 静态构建..."
cd "$PROJECT_DIR"
npm run build

echo "2/3 同步静态构建产物 dist/ 到服务器 /var/www/blog ..."
rsync -avz --no-owner --no-group --delete "${DRY_RUN_FLAG[@]}" \
  -e "ssh -p $PORT -i $KEY -o IdentitiesOnly=yes" \
  "$PROJECT_DIR/dist/" "$REMOTE:/var/www/blog/"

if [ "${#DRY_RUN_FLAG[@]}" -gt 0 ]; then
  echo "预演结束，未修改线上文件。"
  exit 0
fi

echo "3/3 修正线上静态文件权限并同步原始内容备份到 GitHub..."
rsync -avz --no-owner --no-group --delete \
  --exclude '.git/' --exclude '.gitignore' --exclude 'publish.sh' --exclude '.DS_Store' \
  -e "ssh -p $PORT -i $KEY -o IdentitiesOnly=yes" \
  "$CONTENT_DIR/" "$REMOTE:/srv/blog/content/"

ssh -p "$PORT" -i "$KEY" -o IdentitiesOnly=yes "$REMOTE" \
  'chown -R www-data:www-data /var/www/blog && chown -R root:root /srv/blog && /usr/local/bin/blog-backup.sh'

echo "新版博客已发布上线：https://genghaoqi.com"
