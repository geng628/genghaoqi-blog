#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# genghaoqi.com Nginx 性能优化配置一键安全应用脚本
# 流程：前置检查 -> 时间戳备份原配置 -> 上传新配置 -> nginx -t 强校验（失败自动回滚）
#       -> systemctl reload nginx -> curl -sI 自动复验 HTTP/2、Gzip 与 Cache-Control
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONF_LOCAL="${CONF_LOCAL:-$SCRIPT_DIR/nginx-genghaoqi.conf}"

REMOTE="${NGINX_REMOTE:-root@191.223.217.242}"
PORT="${NGINX_SSH_PORT:-22022}"
KEY="${NGINX_SSH_KEY:-$HOME/.ssh/dmit_key}"

REMOTE_TARGET="/etc/nginx/sites-available/blog"
REMOTE_ENABLED="/etc/nginx/sites-enabled/blog"
BACKUP_DIR="/var/backups/nginx"
SITE_URL="${SITE_URL:-https://genghaoqi.com}"

DRY_RUN=false

usage() {
  cat <<'EOF'
用法：
  ops/apply-nginx-perf.sh [选项]

选项：
  -n, --dry-run   只读预演：连接服务器核对版本与配置差异（diff），不修改线上任何文件
  -h, --help      显示本帮助信息

环境变量覆盖（可选）：
  CONF_LOCAL      本地 Nginx 配置文件路径（默认：ops/nginx-genghaoqi.conf）
  NGINX_REMOTE    SSH 目标主机（默认：root@191.223.217.242）
  NGINX_SSH_PORT  SSH 端口（默认：22022）
  NGINX_SSH_KEY   SSH 私钥路径（默认：$HOME/.ssh/dmit_key）
  SITE_URL        验收目标 URL（默认：https://genghaoqi.com）
EOF
}

for arg in "$@"; do
  case "$arg" in
    -n|--dry-run)
      DRY_RUN=true
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "错误：未知参数 [$arg]" >&2
      usage >&2
      exit 2
      ;;
  esac
done

SSH_OPTS=(-p "$PORT" -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=10)
SCP_OPTS=(-P "$PORT" -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=10)

ssh_run() {
  ssh "${SSH_OPTS[@]}" "$REMOTE" "$@"
}

# --- 前置检查 -----------------------------------------------------------------
if [[ ! -f "$CONF_LOCAL" || ! -s "$CONF_LOCAL" ]]; then
  echo "错误：本地配置文件不存在或为空：$CONF_LOCAL" >&2
  exit 1
fi

if [[ ! -f "$KEY" ]]; then
  echo "错误：SSH 私钥不存在：$KEY" >&2
  exit 1
fi

if ! command -v curl >/dev/null 2>&1; then
  echo "错误：本机未安装 curl，无法执行上线后响应头复验。" >&2
  exit 1
fi

echo "=== 0/5 核对本地配置与线上连接（${REMOTE}:${PORT}）==="
ssh_run "nginx -v && test -f '${REMOTE_TARGET}'"

REMOTE_LINK="$(ssh_run "readlink -f '${REMOTE_ENABLED}' 2>/dev/null || true")"
if [[ "$REMOTE_LINK" != "$REMOTE_TARGET" ]]; then
  echo "警告：${REMOTE_ENABLED} 当前指向 [${REMOTE_LINK:-未找到}]，而非 ${REMOTE_TARGET}，已中止以避免误改未生效文件。" >&2
  exit 1
fi

# --- 预演模式（完全只读） -----------------------------------------------------
if [[ "$DRY_RUN" == "true" ]]; then
  echo "=== [预演模式] 以下为线上现存配置与待发布配置的差异（未改动服务器）==="
  ssh_run "cat '$REMOTE_TARGET'" | diff -u --label "remote:$REMOTE_TARGET" --label "local:$CONF_LOCAL" - "$CONF_LOCAL" || true
  echo "=== 预演结束，未对服务器做任何写入或重载 ==="
  exit 0
fi

# --- 1/5 时间戳备份原配置 -----------------------------------------------------
TS="$(date +%Y%m%d-%H%M%S)"
BACKUP_PATH="${BACKUP_DIR}/blog.${TS}.bak"
REMOTE_TMP="/tmp/nginx-genghaoqi.${TS}.conf"

echo "=== 1/5 时间戳备份线上原配置 -> $BACKUP_PATH ==="
ssh_run "mkdir -p '$BACKUP_DIR' && cp -a '$REMOTE_TARGET' '$BACKUP_PATH' && test -s '$BACKUP_PATH'"
echo "已备份至：$BACKUP_PATH"

rollback_remote() {
  local reason="$1"
  echo "!!! 触发自动回滚：${reason}" >&2
  ssh_run "rm -f '${REMOTE_TMP}' && cp -a '${BACKUP_PATH}' '${REMOTE_TARGET}' && nginx -t" || {
    echo "!!! 严重警告：回滚后校验异常，请立即手动 SSH 检查 ${REMOTE_TARGET} 与备份 ${BACKUP_PATH}" >&2
    exit 1
  }
  echo "已成功将 ${REMOTE_TARGET} 回滚至备份 ${BACKUP_PATH}，且原配置 nginx -t 校验通过。" >&2
}

# --- 2/5 上传新配置并原子落盘 -------------------------------------------------
echo "=== 2/5 上传优化配置并替换 $REMOTE_TARGET ==="
scp "${SCP_OPTS[@]}" "$CONF_LOCAL" "${REMOTE}:${REMOTE_TMP}"
ssh_run "install -o root -g root -m 0644 '$REMOTE_TMP' '$REMOTE_TARGET' && rm -f '$REMOTE_TMP'"

# --- 3/5 nginx -t 语法强校验（失败自动回滚） -----------------------------------
echo "=== 3/5 执行线上 nginx -t 语法与配置强校验 ==="
if ! ssh_run "nginx -t"; then
  rollback_remote "nginx -t 校验失败"
  exit 1
fi

# --- 4/5 平滑重载 Nginx -------------------------------------------------------
echo "=== 4/5 校验通过，执行 systemctl reload nginx ==="
if ! ssh_run "systemctl reload nginx && systemctl is-active --quiet nginx"; then
  rollback_remote "systemctl reload nginx 失败"
  ssh_run "systemctl reload nginx" || true
  exit 1
fi

# --- 5/5 自动 curl -sI 复验响应头 ---------------------------------------------
echo "=== 5/5 自动复验 HTTP/2、Gzip 压缩与分级 Cache-Control 响应头 ==="

# 动态探测线上实际存在的资产路径（避免构建哈希变化导致写死路径失效）
CSS_REL_PATH="$(ssh_run "find /var/www/blog/_astro -maxdepth 1 -type f -name '*.css' -print -quit 2>/dev/null | sed 's|^/var/www/blog||'" || true)"
FONT_REL_PATH="$(ssh_run "find /var/www/blog/fonts -maxdepth 1 -type f -name '*.woff2' -print -quit 2>/dev/null | sed 's|^/var/www/blog||'" || true)"
BG_REL_PATH="$(ssh_run "find /var/www/blog/images/bg -maxdepth 1 -type f -name '*.webp' -print -quit 2>/dev/null | sed 's|^/var/www/blog||'" || true)"

FAIL_COUNT=0

fetch_headers() {
  local path="$1"
  curl -sI --http2 --max-time 15 -H "Accept-Encoding: gzip" "${SITE_URL}${path}" | tr -d '\r'
}

assert_header() {
  local label="$1"
  local headers="$2"
  local pattern="$3"
  local desc="$4"
  if printf '%s\n' "$headers" | grep -qiE "$pattern"; then
    echo "  [PASS] ${label} -> ${desc}"
  else
    echo "  [FAIL] ${label} -> 缺少预期：${desc}（匹配规则：${pattern}）" >&2
    FAIL_COUNT=$((FAIL_COUNT + 1))
  fi
}

print_key_headers() {
  local headers="$1"
  printf '%s\n' "$headers" | grep -iE '^(HTTP/|content-type:|content-encoding:|vary:|cache-control:|etag:|location:)' | sed 's/^/         /' || true
}

# 5.1 首页 HTML
HDR_HOME="$(fetch_headers "/")"
echo "[检查 1] GET /"
print_key_headers "$HDR_HOME"
assert_header "/" "$HDR_HOME" '^HTTP/2 200' "HTTP/2 200"
assert_header "/" "$HDR_HOME" '^content-encoding:[[:space:]]*gzip' "Content-Encoding: gzip"
assert_header "/" "$HDR_HOME" '^vary:.*accept-encoding' "Vary: Accept-Encoding"
assert_header "/" "$HDR_HOME" '^cache-control:[[:space:]]*public, max-age=60, stale-while-revalidate=86400' "Cache-Control: public, max-age=60, stale-while-revalidate=86400"

# 5.2 Astro 哈希 CSS
if [[ -n "$CSS_REL_PATH" ]]; then
  HDR_CSS="$(fetch_headers "$CSS_REL_PATH")"
  echo "[检查 2] GET $CSS_REL_PATH"
  print_key_headers "$HDR_CSS"
  assert_header "$CSS_REL_PATH" "$HDR_CSS" '^HTTP/2 200' "HTTP/2 200"
  assert_header "$CSS_REL_PATH" "$HDR_CSS" '^content-encoding:[[:space:]]*gzip' "Content-Encoding: gzip"
  assert_header "$CSS_REL_PATH" "$HDR_CSS" '^vary:.*accept-encoding' "Vary: Accept-Encoding"
  assert_header "$CSS_REL_PATH" "$HDR_CSS" '^cache-control:[[:space:]]*public, max-age=31536000, immutable' "Cache-Control: 1y immutable"
else
  echo "  [WARN] 未在 /var/www/blog/_astro/ 找到 .css 文件，跳过 CSS 专项校验" >&2
fi

# 5.3 搜索索引 JSON
HDR_JSON="$(fetch_headers "/search-index.json")"
echo "[检查 3] GET /search-index.json"
print_key_headers "$HDR_JSON"
assert_header "/search-index.json" "$HDR_JSON" '^HTTP/2 200' "HTTP/2 200"
assert_header "/search-index.json" "$HDR_JSON" '^content-encoding:[[:space:]]*gzip' "Content-Encoding: gzip"
assert_header "/search-index.json" "$HDR_JSON" '^vary:.*accept-encoding' "Vary: Accept-Encoding"
assert_header "/search-index.json" "$HDR_JSON" '^cache-control:[[:space:]]*public, max-age=60, stale-while-revalidate=86400' "Cache-Control: public, max-age=60, stale-while-revalidate=86400"

# 5.4 RSS & robots.txt
HDR_XML="$(fetch_headers "/index.xml")"
echo "[检查 4] GET /index.xml"
print_key_headers "$HDR_XML"
assert_header "/index.xml" "$HDR_XML" '^HTTP/2 200' "HTTP/2 200"
assert_header "/index.xml" "$HDR_XML" '^content-encoding:[[:space:]]*gzip' "Content-Encoding: gzip"
assert_header "/index.xml" "$HDR_XML" '^cache-control:[[:space:]]*public, no-cache' "Cache-Control: public, no-cache"

HDR_ROBOTS="$(fetch_headers "/robots.txt")"
echo "[检查 5] GET /robots.txt"
print_key_headers "$HDR_ROBOTS"
assert_header "/robots.txt" "$HDR_ROBOTS" '^HTTP/2 200' "HTTP/2 200"
assert_header "/robots.txt" "$HDR_ROBOTS" '^cache-control:[[:space:]]*public, no-cache' "Cache-Control: public, no-cache"

# 5.5 字体与背景资源强缓存
if [[ -n "$FONT_REL_PATH" ]]; then
  HDR_FONT="$(fetch_headers "$FONT_REL_PATH")"
  echo "[检查 6] GET $FONT_REL_PATH"
  print_key_headers "$HDR_FONT"
  assert_header "$FONT_REL_PATH" "$HDR_FONT" '^HTTP/2 200' "HTTP/2 200"
  assert_header "$FONT_REL_PATH" "$HDR_FONT" '^cache-control:[[:space:]]*public, max-age=31536000, immutable' "Cache-Control: 1y immutable"
fi

if [[ -n "$BG_REL_PATH" ]]; then
  HDR_BG="$(fetch_headers "$BG_REL_PATH")"
  echo "[检查 7] GET $BG_REL_PATH"
  print_key_headers "$HDR_BG"
  assert_header "$BG_REL_PATH" "$HDR_BG" '^HTTP/2 200' "HTTP/2 200"
  assert_header "$BG_REL_PATH" "$HDR_BG" '^cache-control:[[:space:]]*public, max-age=31536000, immutable' "Cache-Control: 1y immutable"
fi

HDR_GRAIN="$(fetch_headers "/images/paper-grain.webp")"
echo "[检查 8] GET /images/paper-grain.webp"
print_key_headers "$HDR_GRAIN"
assert_header "/images/paper-grain.webp" "$HDR_GRAIN" '^HTTP/2 200' "HTTP/2 200"
assert_header "/images/paper-grain.webp" "$HDR_GRAIN" '^cache-control:[[:space:]]*public, max-age=31536000, immutable' "Cache-Control: 1y immutable"

# 5.6 目录跳转不泄露 8443 端口
SITE_URL_REGEX="${SITE_URL//./\\.}"
HDR_REDIR="$(fetch_headers "/posts")"
echo "[检查 9] GET /posts（验证目录补全跳转不泄露 :8443）"
print_key_headers "$HDR_REDIR"
assert_header "/posts" "$HDR_REDIR" '^HTTP/2 301' "HTTP/2 301"
assert_header "/posts" "$HDR_REDIR" "^location:[[:space:]]*${SITE_URL_REGEX}/posts/$" "Location: ${SITE_URL}/posts/（无 :8443 泄露）"

# 5.7 自定义 404 响应头
HDR_404="$(fetch_headers "/__nginx_perf_404_verify__")"
echo "[检查 10] GET /__nginx_perf_404_verify__（验证自定义 404）"
print_key_headers "$HDR_404"
assert_header "/404" "$HDR_404" '^HTTP/2 404' "HTTP/2 404"
assert_header "/404" "$HDR_404" '^cache-control:[[:space:]]*public, no-cache' "Cache-Control: public, no-cache"

echo ""
if [[ "$FAIL_COUNT" -gt 0 ]]; then
  echo "!!! 复验未完全通过（共 $FAIL_COUNT 项失败）。如需手动回滚，请执行：" >&2
  echo "    ssh -p $PORT -i $KEY -o IdentitiesOnly=yes $REMOTE \"cp -a '$BACKUP_PATH' '$REMOTE_TARGET' && nginx -t && systemctl reload nginx\"" >&2
  exit 1
fi

echo "=============================================================================="
echo "全部 10 项线上复验通过！Nginx 性能优化配置已安全生效。"
echo "线上原配置备份保留在：$BACKUP_PATH"
echo "如需随时回滚，执行："
echo "  ssh -p $PORT -i $KEY -o IdentitiesOnly=yes $REMOTE \"cp -a '$BACKUP_PATH' '$REMOTE_TARGET' && nginx -t && systemctl reload nginx\""
echo "=============================================================================="
