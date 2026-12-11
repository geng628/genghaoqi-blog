/**
 * 路由器配置与纯 URL/哈希工具（导航路径与文章路由正则直接派生自 site.ts 单一真源）
 */
import { NAV_ITEMS, SERIES_MAP } from '../../config/site.ts';

export const MAX_CACHE_ENTRIES = 40;
export const MAX_SCROLL_HISTORY = 200;
export const CACHE_TTL_MS = 5 * 60 * 1000;
export const MAX_CONCURRENT_PREFETCH = 2;
export const VIEWPORT_PREFETCH_LIMIT = 6;

export const PRIMARY_NAV_PATHS: readonly string[] = NAV_ITEMS.map((item) => item.href);

const ARTICLE_SECTIONS = ['posts', ...Object.keys(SERIES_MAP)];
const ESCAPED_SECTIONS = ARTICLE_SECTIONS.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
export const ARTICLE_PATH_RE = new RegExp(`^\\/(?:${ESCAPED_SECTIONS.join('|')})\\/[^/]+\\/?$`);

export const NON_HTML_EXT_RE =
  /\.(?:png|jpe?g|webp|avif|gif|svg|ico|pdf|zip|gz|tar|webm|mp4|mp3|ogg|woff2?|ttf|otf|css|mjs|cjs|js|json|xml|txt|map)$/i;

export const MODULE_SYNTAX_RE = /\b(?:import|export)\b/;

export const EXCLUDED_PATHS = new Set([
  '/index.xml',
  '/search-index.json',
  '/robots.txt',
  '/favicon.svg',
]);

export const CLASSIC_INLINE_TYPES = new Set([
  '',
  'text/javascript',
  'application/javascript',
  'application/x-page-script',
]);

export function hashCss(css: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < css.length; i += 1) {
    h ^= css.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(36)}-${css.length.toString(36)}`;
}

export function normalizeInternalUrl(
  raw: string | URL,
  baseHref = typeof window !== 'undefined' ? window.location.href : 'https://genghaoqi.com/'
): URL | null {
  try {
    const base = new URL(baseHref);
    const url = raw instanceof URL ? new URL(raw.href) : new URL(raw, base.href);
    if (url.origin !== base.origin) return null;
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (EXCLUDED_PATHS.has(url.pathname)) return null;
    if (NON_HTML_EXT_RE.test(url.pathname)) return null;
    return url;
  } catch {
    return null;
  }
}

export function getCacheKey(url: URL): string {
  return `${url.pathname}${url.search}`;
}
