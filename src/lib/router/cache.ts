/**
 * 页面内存 LRU 缓存、HTMLTemplateElement 预解析与 inFlight 去重拉取器
 */
import { scheduleIdle } from '../dom-utils.ts';
import {
  CACHE_TTL_MS,
  CLASSIC_INLINE_TYPES,
  MAX_CACHE_ENTRIES,
  MAX_SCROLL_HISTORY,
  MODULE_SYNTAX_RE,
  getCacheKey,
  hashCss,
  normalizeInternalUrl,
} from './config.ts';
import type { CachedPage, InlineModuleEntry, InlineStyleEntry } from './types.ts';

function buildMainTemplate(
  sourceMain: HTMLElement,
  isLiveDocument: boolean
): {
  template: HTMLTemplateElement;
  inlineStyles: InlineStyleEntry[];
  inlineClassicScripts: string[];
} {
  const template = document.createElement('template');
  const inlineStyles: InlineStyleEntry[] = [];
  const inlineClassicScripts: string[] = [];

  for (const child of Array.from(sourceMain.childNodes)) {
    template.content.appendChild(
      isLiveDocument ? child.cloneNode(true) : document.adoptNode(child)
    );
  }

  // 剥离 <main> 内所有 <style>：按内容 hash 去重常驻 <head>，根治切入互动长文全文档样式重算
  const seenStyleHashes = new Set<string>();
  for (const st of Array.from(template.content.querySelectorAll<HTMLStyleElement>('style'))) {
    const css = (st.textContent || '').trim();
    if (css) {
      const hash = hashCss(css);
      if (!seenStyleHashes.has(hash)) {
        seenStyleHashes.add(hash);
        inlineStyles.push({ hash, css });
      }
    }
    st.remove();
  }

  // 剥离 <main> 内所有 <script>：经典内联脚本提取到数组延后执行，module 脚本已单独去重处理
  for (const sc of Array.from(template.content.querySelectorAll<HTMLScriptElement>('script'))) {
    if (!sc.hasAttribute('src')) {
      const type = (sc.getAttribute('type') || '').trim().toLowerCase();
      if (CLASSIC_INLINE_TYPES.has(type)) {
        const code = (sc.textContent || '').trim();
        if (code) inlineClassicScripts.push(code);
      }
    }
    sc.remove();
  }

  return { template, inlineStyles, inlineClassicScripts };
}

export function extractPageFromDocument(
  doc: Document,
  url: URL,
  isLiveDocument = false
): CachedPage | null {
  if (doc.querySelector('meta[http-equiv="refresh" i]')) {
    return null;
  }

  const mainEl = doc.querySelector<HTMLElement>('main.paper-main');
  if (!mainEl) return null;

  const rawPageType = doc.documentElement.getAttribute('data-page-type');
  const pageType: 'home' | 'inner' = rawPageType === 'home' ? 'home' : 'inner';

  const paperSheet = doc.querySelector<HTMLElement>('.paper-sheet');
  const paperStage = doc.querySelector<HTMLElement>('.paper-stage');
  const wide = Boolean(
    paperSheet?.classList.contains('paper-sheet--wide') ||
      paperStage?.classList.contains('paper-stage--wide')
  );
  const isHome = pageType === 'home' || Boolean(paperStage?.classList.contains('paper-stage--home'));

  const bookplateStage = doc.querySelector<HTMLElement>('.rem-bookplate-stage');
  const bookplateLayout =
    bookplateStage?.getAttribute('data-bookplate-layout') || (wide ? 'article' : 'standard');

  const readingProgressEl = doc.getElementById('reading-progress');
  const showReadingProgress =
    readingProgressEl?.getAttribute('data-reading-progress') === 'true';

  const descMeta = doc.querySelector<HTMLMetaElement>('meta[name="description"]');
  const canonicalLink = doc.querySelector<HTMLLinkElement>('link[rel="canonical"]');

  const moduleScripts: string[] = [];
  const seenScripts = new Set<string>();
  doc.querySelectorAll<HTMLScriptElement>('script[type="module"][src]').forEach((el) => {
    const src = el.getAttribute('src');
    if (!src) return;
    try {
      const resolved = new URL(src, url.href).href;
      if (!seenScripts.has(resolved)) {
        seenScripts.add(resolved);
        moduleScripts.push(resolved);
      }
    } catch {}
  });

  const inlineModuleScripts: InlineModuleEntry[] = [];
  const seenInlineModules = new Set<string>();
  doc.querySelectorAll<HTMLScriptElement>('script[type="module"]:not([src])').forEach((el) => {
    const code = (el.textContent || '').trim();
    if (!code || seenInlineModules.has(code)) return;
    seenInlineModules.add(code);
    let compiled: (() => void) | null = null;
    if (!MODULE_SYNTAX_RE.test(code)) {
      try {
        compiled = new Function(code) as () => void;
      } catch {
        compiled = null;
      }
    }
    inlineModuleScripts.push({ code, compiled });
  });

  const stylesheets: string[] = [];
  const seenStyles = new Set<string>();
  doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]').forEach((el) => {
    const href = el.getAttribute('href');
    if (!href) return;
    try {
      const resolved = new URL(href, url.href).href;
      if (!seenStyles.has(resolved)) {
        seenStyles.add(resolved);
        stylesheets.push(resolved);
      }
    } catch {}
  });

  const {
    template: mainTemplate,
    inlineStyles,
    inlineClassicScripts,
  } = buildMainTemplate(mainEl, isLiveDocument);
  const preparedFragment = isLiveDocument
    ? null
    : (mainTemplate.content.cloneNode(true) as DocumentFragment);

  return {
    key: getCacheKey(url),
    finalUrl: `${url.pathname}${url.search}`,
    title: doc.title || '',
    description: descMeta?.getAttribute('content') || '',
    canonical: canonicalLink?.getAttribute('href') || url.href,
    pageType,
    wide,
    isHome,
    bookplateLayout,
    showReadingProgress,
    mainTemplate,
    preparedFragment,
    inlineStyles,
    inlineClassicScripts,
    moduleScripts,
    inlineModuleScripts,
    stylesheets,
    fetchedAt: Date.now(),
  };
}

export function scheduleFragmentReplenish(page: CachedPage): void {
  const replenish = () => {
    if (!page.preparedFragment) {
      page.preparedFragment = page.mainTemplate.content.cloneNode(true) as DocumentFragment;
    }
  };
  window.setTimeout(() => scheduleIdle(replenish, 1000, 0), 650);
}

export interface PageCacheStore {
  get: (key: string) => CachedPage | undefined;
  peek: (key: string) => CachedPage | undefined;
  has: (key: string) => boolean;
  set: (page: CachedPage) => void;
  size: () => number;
  hasInFlight: (key: string) => boolean;
  fetchPage: (
    url: URL,
    options?: { forceRefresh?: boolean; prewarmStyles?: boolean }
  ) => Promise<CachedPage | null>;
  saveScroll: (idx: number, y: number) => void;
  hasScroll: (idx: number) => boolean;
  getScroll: (idx: number) => number;
}

export function createPageCacheStore(
  onPrewarmStyles: (entries: InlineStyleEntry[]) => void
): PageCacheStore {
  const pageCache = new Map<string, CachedPage>();
  const inFlight = new Map<string, Promise<CachedPage | null>>();
  const scrollPositions = new Map<number, number>();

  function get(key: string): CachedPage | undefined {
    const hit = pageCache.get(key);
    if (!hit) return undefined;
    pageCache.delete(key);
    pageCache.set(key, hit);
    return hit;
  }

  function set(page: CachedPage): void {
    pageCache.delete(page.key);
    pageCache.set(page.key, page);
    while (pageCache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = pageCache.keys().next().value;
      if (oldestKey === undefined) break;
      pageCache.delete(oldestKey);
    }
  }

  function saveScroll(idx: number, y: number): void {
    scrollPositions.delete(idx);
    scrollPositions.set(idx, y);
    while (scrollPositions.size > MAX_SCROLL_HISTORY) {
      const oldest = scrollPositions.keys().next().value;
      if (oldest === undefined) break;
      scrollPositions.delete(oldest);
    }
  }

  function fetchPage(
    url: URL,
    options: { forceRefresh?: boolean; prewarmStyles?: boolean } = {}
  ): Promise<CachedPage | null> {
    const key = getCacheKey(url);
    if (!options.forceRefresh) {
      const cached = get(key);
      if (cached) {
        if (Date.now() - cached.fetchedAt > CACHE_TTL_MS && !inFlight.has(key)) {
          void fetchPage(url, { forceRefresh: true });
        }
        return Promise.resolve(cached);
      }
    }

    const pending = inFlight.get(key);
    if (pending) return pending;

    const promise = fetch(`${url.pathname}${url.search}`, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'text/html,application/xhtml+xml' },
    })
      .then(async (res) => {
        if (res.status >= 500) return null;
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
          return null;
        }
        const htmlText = await res.text();
        const finalUrl = normalizeInternalUrl(res.url || url.href) ?? url;
        const doc = new DOMParser().parseFromString(htmlText, 'text/html');
        const parsed = extractPageFromDocument(doc, finalUrl, false);
        if (!parsed) return null;

        if (res.ok) {
          set(parsed);
          if (parsed.key !== key) set({ ...parsed, key });
          if (options.prewarmStyles && parsed.inlineStyles.length > 0) {
            onPrewarmStyles(parsed.inlineStyles);
          }
        }
        return parsed;
      })
      .catch(() => null)
      .finally(() => {
        inFlight.delete(key);
      });

    inFlight.set(key, promise);
    return promise;
  }

  return {
    get,
    peek: (key) => pageCache.get(key),
    has: (key) => pageCache.has(key),
    set,
    size: () => pageCache.size,
    hasInFlight: (key) => inFlight.has(key),
    fetchPage,
    saveScroll,
    hasScroll: (idx) => scrollPositions.has(idx),
    getScroll: (idx) => scrollPositions.get(idx) ?? 0,
  };
}
