/**
 * 0ms 内存级局部静态路由器（彻底替代 Astro <ClientRouter /> 与 document.startViewTransition()）
 *
 * 核心机制：
 * 1. Map + LRU (<= 40) + 5 分钟 TTL 后台保鲜（Stale-While-Revalidate），命中后 0ms 瞬切；
 * 2. 预取阶段预解析并缓存为 HTMLTemplateElement，切页用 cloneNode(true) 零 HTML 解析；
 * 3. inFlight Promise 去重：空闲预拉 / 视口预拉 / hover / pointerdown / click 共享同一请求，零双发包；
 * 4. 真正的「留壳换芯」：仅替换 <main class="paper-main"> 内部节点，固定顶栏、全屏背景视频、
 *    毛玻璃书页、藏书票舞台、搜索弹窗、页脚永远留在 DOM 树中绝不销毁；
 * 5. 顶栏朱砂红纯 GPU 滑动指示条（几何坐标缓存 0 FSL，第 0ms 跟手）+ 0ms 瞬切内容替换（零整树提层）；
 * 6. 剥离并哈希去重 <main> 内联 <style> 常驻 <head>，内存 Map 记录历史滚动（滚动期间 0 次 replaceState），
 *    动态去重加载外链与内联 ES module，文章互动图解脚本延后 2 帧执行消除 Long Task。
 */

interface InlineStyleEntry {
  hash: string;
  css: string;
}

interface CachedPage {
  key: string;
  finalUrl: string;
  title: string;
  description: string;
  canonical: string;
  pageType: 'home' | 'inner';
  wide: boolean;
  isHome: boolean;
  bookplateLayout: string;
  showReadingProgress: boolean;
  mainTemplate: HTMLTemplateElement;
  preparedFragment: DocumentFragment | null;
  inlineStyles: InlineStyleEntry[];
  inlineClassicScripts: string[];
  moduleScripts: string[];
  inlineModuleScripts: Array<{ code: string; compiled: (() => void) | null }>;
  stylesheets: string[];
  fetchedAt: number;
}

interface NavMetric {
  link: HTMLAnchorElement;
  href: string;
  matches: string[];
  x: number;
  w: number;
}

interface InstantHistoryState {
  __instantRouter?: boolean;
  idx?: number;
  url?: string;
}

interface InstantRouterWindow extends Window {
  __instantRouterBooted?: boolean;
  __instantRouter?: {
    navigate: (url: string, options?: { replace?: boolean }) => Promise<void>;
    prefetch: (url: string, priority?: 'high' | 'low') => void;
    getCacheSize: () => number;
  };
}

const MAX_CACHE_ENTRIES = 40;
const MAX_SCROLL_HISTORY = 200;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CONCURRENT_PREFETCH = 2;
const VIEWPORT_PREFETCH_LIMIT = 6;
const PRIMARY_NAV_PATHS = ['/', '/posts/', '/series/', '/tags/'] as const;

const NON_HTML_EXT_RE =
  /\.(?:png|jpe?g|webp|avif|gif|svg|ico|pdf|zip|gz|tar|webm|mp4|mp3|ogg|woff2?|ttf|otf|css|mjs|cjs|js|json|xml|txt|map)$/i;

const ARTICLE_PATH_RE = /^\/(?:posts|wheels|rcore)\/[^/]+\/?$/;
const MODULE_SYNTAX_RE = /\b(?:import|export)\b/;

const EXCLUDED_PATHS = new Set(['/index.xml', '/search-index.json', '/robots.txt', '/favicon.svg']);
const CLASSIC_INLINE_TYPES = new Set([
  '',
  'text/javascript',
  'application/javascript',
  'application/x-page-script',
]);

interface PageScriptScope {
  run: (code: string) => void;
  cleanup: () => void;
}

function createPageScriptScope(): PageScriptScope {
  let disposed = false;
  const listeners: Array<{
    target: EventTarget;
    type: string;
    wrapped: EventListener;
    original: EventListenerOrEventListenerObject;
    capture: boolean;
  }> = [];
  const intervals = new Set<number>();
  const timeouts = new Set<number>();
  const rafs = new Set<number>();

  const getCapture = (options?: boolean | AddEventListenerOptions): boolean =>
    typeof options === 'boolean' ? options : Boolean(options?.capture);

  const addListener = (
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions
  ): void => {
    if (disposed || !listener) return;
    const capture = getCapture(options);
    const wrapped: EventListener = (event) => {
      if (disposed) return;
      if (typeof listener === 'function') {
        listener.call(target, event);
      } else if (typeof listener.handleEvent === 'function') {
        listener.handleEvent(event);
      }
    };
    target.addEventListener(type, wrapped, options);
    listeners.push({ target, type, wrapped, original: listener, capture });
  };

  const removeListener = (
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions
  ): void => {
    if (!listener) return;
    const capture = getCapture(options);
    for (let i = listeners.length - 1; i >= 0; i -= 1) {
      const entry = listeners[i];
      if (
        entry.target === target &&
        entry.type === type &&
        entry.original === listener &&
        entry.capture === capture
      ) {
        target.removeEventListener(type, entry.wrapped, options);
        listeners.splice(i, 1);
        return;
      }
    }
    target.removeEventListener(type, listener, options);
  };

  const scopedSetInterval = (
    handler: TimerHandler,
    timeout?: number,
    ...args: unknown[]
  ): number => {
    if (disposed) return 0;
    const id = window.setInterval(
      (...cbArgs: unknown[]) => {
        if (disposed) {
          window.clearInterval(id);
          intervals.delete(id);
          return;
        }
        if (typeof handler === 'function') {
          handler(...cbArgs);
        } else if (typeof handler === 'string') {
          (new Function(handler) as () => void)();
        }
      },
      timeout,
      ...args
    );
    intervals.add(id);
    return id;
  };

  const scopedClearInterval = (id?: number): void => {
    if (typeof id === 'number') {
      intervals.delete(id);
      window.clearInterval(id);
    }
  };

  const scopedSetTimeout = (
    handler: TimerHandler,
    timeout?: number,
    ...args: unknown[]
  ): number => {
    if (disposed) return 0;
    let id = 0;
    id = window.setTimeout(
      (...cbArgs: unknown[]) => {
        timeouts.delete(id);
        if (disposed) return;
        if (typeof handler === 'function') {
          handler(...cbArgs);
        } else if (typeof handler === 'string') {
          (new Function(handler) as () => void)();
        }
      },
      timeout,
      ...args
    );
    timeouts.add(id);
    return id;
  };

  const scopedClearTimeout = (id?: number): void => {
    if (typeof id === 'number') {
      timeouts.delete(id);
      window.clearTimeout(id);
    }
  };

  const scopedRequestAnimationFrame = (cb: FrameRequestCallback): number => {
    if (disposed) return 0;
    let id = 0;
    id = window.requestAnimationFrame((ts) => {
      rafs.delete(id);
      if (disposed) return;
      cb(ts);
    });
    rafs.add(id);
    return id;
  };

  const scopedCancelAnimationFrame = (id: number): void => {
    rafs.delete(id);
    window.cancelAnimationFrame(id);
  };

  const scopedDocument = new Proxy(Object.create(null) as Document, {
    get(_target, prop) {
      if (prop === 'addEventListener') {
        return (
          type: string,
          listener: EventListenerOrEventListenerObject | null,
          options?: boolean | AddEventListenerOptions
        ) => addListener(document, type, listener, options);
      }
      if (prop === 'removeEventListener') {
        return (
          type: string,
          listener: EventListenerOrEventListenerObject | null,
          options?: boolean | EventListenerOptions
        ) => removeListener(document, type, listener, options);
      }
      if (prop === 'defaultView') return scopedWindow;
      const val = Reflect.get(document, prop, document);
      return typeof val === 'function' && !('prototype' in val) ? val.bind(document) : val;
    },
    set(_target, prop, value) {
      return Reflect.set(document, prop, value, document);
    },
    has(_target, prop) {
      return Reflect.has(document, prop);
    },
  });

  const scopedWindow = new Proxy(Object.create(null) as Window, {
    get(_target, prop) {
      if (prop === 'addEventListener') {
        return (
          type: string,
          listener: EventListenerOrEventListenerObject | null,
          options?: boolean | AddEventListenerOptions
        ) => addListener(window, type, listener, options);
      }
      if (prop === 'removeEventListener') {
        return (
          type: string,
          listener: EventListenerOrEventListenerObject | null,
          options?: boolean | EventListenerOptions
        ) => removeListener(window, type, listener, options);
      }
      if (prop === 'setInterval') return scopedSetInterval;
      if (prop === 'clearInterval') return scopedClearInterval;
      if (prop === 'setTimeout') return scopedSetTimeout;
      if (prop === 'clearTimeout') return scopedClearTimeout;
      if (prop === 'requestAnimationFrame') return scopedRequestAnimationFrame;
      if (prop === 'cancelAnimationFrame') return scopedCancelAnimationFrame;
      if (prop === 'document') return scopedDocument;
      if (prop === 'window' || prop === 'self' || prop === 'globalThis') return scopedWindow;
      const val = Reflect.get(window, prop, window);
      return typeof val === 'function' && !('prototype' in val) ? val.bind(window) : val;
    },
    set(_target, prop, value) {
      return Reflect.set(window, prop, value, window);
    },
    has(_target, prop) {
      return Reflect.has(window, prop);
    },
  });

  return {
    run(code: string): void {
      if (disposed || !code.trim()) return;
      const runner = new Function(
        'window',
        'document',
        'self',
        'globalThis',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        code
      );
      runner.call(
        scopedWindow,
        scopedWindow,
        scopedDocument,
        scopedWindow,
        scopedWindow,
        scopedSetInterval,
        scopedClearInterval,
        scopedSetTimeout,
        scopedClearTimeout,
        scopedRequestAnimationFrame,
        scopedCancelAnimationFrame
      );
    },
    cleanup(): void {
      if (disposed) return;
      disposed = true;
      for (const entry of listeners) {
        entry.target.removeEventListener(entry.type, entry.wrapped, entry.capture);
      }
      listeners.length = 0;
      for (const id of intervals) {
        window.clearInterval(id);
      }
      intervals.clear();
      for (const id of timeouts) {
        window.clearTimeout(id);
      }
      timeouts.clear();
      for (const id of rafs) {
        window.cancelAnimationFrame(id);
      }
      rafs.clear();
    },
  };
}

function hashCss(css: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < css.length; i += 1) {
    h ^= css.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(36)}-${css.length.toString(36)}`;
}

export function initInstantRouter(): void {
  const win = window as InstantRouterWindow;
  if (win.__instantRouterBooted) return;
  win.__instantRouterBooted = true;

  const pageCache = new Map<string, CachedPage>();
  const inFlight = new Map<string, Promise<CachedPage | null>>();
  const loadedModules = new Set<string>();
  const loadedInlineModules = new Set<string>();
  const loadedStylesheets = new Set<string>();
  const loadedInlineStyles = new Set<string>();
  const scrollPositions = new Map<number, number>();

  const lowPriorityQueue: string[] = [];
  const lowPriorityQueuedSet = new Set<string>();
  let activeLowPrefetches = 0;

  let currentNavId = 0;
  let currentHistoryIdx = 0;
  let nextHistoryIdx = 1;
  let currentPageKey = '';
  let currentPageUrl = '';
  let activePageScriptScope: PageScriptScope | null = null;
  let loadingShowTimer = 0;
  let loadingHideTimer = 0;
  let viewportScheduleTimer = 0;
  let inlineClassicRaf1 = 0;
  let inlineClassicRaf2 = 0;
  let viewportObserver: IntersectionObserver | null = null;
  let navMetrics: NavMetric[] = [];
  let siteHeaderEl: HTMLElement | null = null;
  let backToTopEl: HTMLElement | null = null;

  const reducedMotionMq = window.matchMedia('(prefers-reduced-motion: reduce)');

  if ('scrollRestoration' in history) {
    history.scrollRestoration = 'manual';
  }

  function isReducedMotion(): boolean {
    return reducedMotionMq.matches;
  }

  function isSaveDataEnabled(): boolean {
    const nav = navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    };
    const conn = nav.connection;
    if (!conn) return false;
    return Boolean(
      conn.saveData || conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g'
    );
  }

  function normalizeInternalUrl(raw: string | URL): URL | null {
    try {
      const url = raw instanceof URL ? new URL(raw.href) : new URL(raw, window.location.href);
      if (url.origin !== window.location.origin) return null;
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
      if (EXCLUDED_PATHS.has(url.pathname)) return null;
      if (NON_HTML_EXT_RE.test(url.pathname)) return null;
      return url;
    } catch {
      return null;
    }
  }

  function getCacheKey(url: URL): string {
    return `${url.pathname}${url.search}`;
  }

  function getCachedPage(key: string): CachedPage | undefined {
    const hit = pageCache.get(key);
    if (!hit) return undefined;
    // LRU：命中后移至 Map 末尾
    pageCache.delete(key);
    pageCache.set(key, hit);
    return hit;
  }

  function setCachedPage(page: CachedPage): void {
    pageCache.delete(page.key);
    pageCache.set(page.key, page);
    while (pageCache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = pageCache.keys().next().value;
      if (oldestKey === undefined) break;
      pageCache.delete(oldestKey);
    }
  }

  function saveScrollPosition(idx: number, y: number): void {
    scrollPositions.delete(idx);
    scrollPositions.set(idx, y);
    while (scrollPositions.size > MAX_SCROLL_HISTORY) {
      const oldest = scrollPositions.keys().next().value;
      if (oldest === undefined) break;
      scrollPositions.delete(oldest);
    }
  }

  function ensureInlineStyles(entries: InlineStyleEntry[]): void {
    for (const entry of entries) {
      if (!entry.css || loadedInlineStyles.has(entry.hash)) continue;
      loadedInlineStyles.add(entry.hash);
      if (document.head.querySelector(`style[data-instant-inline-style="${entry.hash}"]`)) {
        continue;
      }
      const styleEl = document.createElement('style');
      styleEl.dataset.instantInlineStyle = entry.hash;
      styleEl.textContent = entry.css;
      document.head.appendChild(styleEl);
    }
  }

  function schedulePrewarmInlineStyles(entries: InlineStyleEntry[]): void {
    const missing = entries.filter((entry) => entry.css && !loadedInlineStyles.has(entry.hash));
    if (missing.length === 0) return;
    const run = () => ensureInlineStyles(missing);
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(run, { timeout: 600 });
    } else {
      window.setTimeout(run, 60);
    }
  }

  function recordInitialAssets(): void {
    document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]').forEach((el) => {
      const src = el.getAttribute('src');
      if (!src) return;
      try {
        loadedModules.add(new URL(src, window.location.href).href);
      } catch {}
    });

    document
      .querySelectorAll<HTMLScriptElement>('script[type="module"]:not([src])')
      .forEach((el) => {
        const code = (el.textContent || '').trim();
        if (code) loadedInlineModules.add(code);
      });

    document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]').forEach((el) => {
      const href = el.getAttribute('href');
      if (!href) return;
      try {
        loadedStylesheets.add(new URL(href, window.location.href).href);
      } catch {}
    });

    document.head
      .querySelectorAll<HTMLStyleElement>('style[data-instant-inline-style]')
      .forEach((el) => {
        const h = el.dataset.instantInlineStyle;
        if (h) loadedInlineStyles.add(h);
      });

    // 首屏 SSR 若直达互动文章页，将 <main> 内 <style> 提升至 <head> 常驻去重，避免离开/返回重复失效样式表
    const liveMain = document.querySelector<HTMLElement>('main.paper-main');
    if (liveMain) {
      for (const styleEl of Array.from(liveMain.querySelectorAll<HTMLStyleElement>('style'))) {
        const css = (styleEl.textContent || '').trim();
        if (!css) {
          styleEl.remove();
          continue;
        }
        const hash = hashCss(css);
        if (loadedInlineStyles.has(hash)) {
          styleEl.remove();
        } else {
          loadedInlineStyles.add(hash);
          styleEl.dataset.instantInlineStyle = hash;
          document.head.appendChild(styleEl);
        }
      }
    }
  }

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

    if (isLiveDocument) {
      for (const child of Array.from(sourceMain.childNodes)) {
        template.content.appendChild(child.cloneNode(true));
      }
    } else {
      for (const child of Array.from(sourceMain.childNodes)) {
        template.content.appendChild(document.adoptNode(child));
      }
    }

    // 剥离 <main> 内所有 <style>：按内容 hash 去重常驻 <head>，根治切入互动长文全文档样式重算
    const seenStyleHashes = new Set<string>();
    const styles = Array.from(template.content.querySelectorAll<HTMLStyleElement>('style'));
    for (const st of styles) {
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
    const scripts = Array.from(template.content.querySelectorAll<HTMLScriptElement>('script'));
    for (const sc of scripts) {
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

  function extractPageFromDocument(
    doc: Document,
    url: URL,
    isLiveDocument = false
  ): CachedPage | null {
    // 跳过 meta refresh 重定向页，交由浏览器原生处理
    if (doc.querySelector('meta[http-equiv="refresh" i]')) {
      return null;
    }

    const mainEl = doc.querySelector<HTMLElement>('main.paper-main');
    if (!mainEl) return null;

    const htmlEl = doc.documentElement;
    const rawPageType = htmlEl.getAttribute('data-page-type');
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

    const inlineModuleScripts: Array<{ code: string; compiled: (() => void) | null }> = [];
    const seenInlineModules = new Set<string>();
    doc.querySelectorAll<HTMLScriptElement>('script[type="module"]:not([src])').forEach((el) => {
      const code = (el.textContent || '').trim();
      if (code && !seenInlineModules.has(code)) {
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
      }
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

    const key = getCacheKey(url);
    return {
      key,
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

  function fetchPage(
    url: URL,
    options: { forceRefresh?: boolean; prewarmStyles?: boolean } = {}
  ): Promise<CachedPage | null> {
    const key = getCacheKey(url);
    if (!options.forceRefresh) {
      const cached = getCachedPage(key);
      if (cached) {
        if (Date.now() - cached.fetchedAt > CACHE_TTL_MS && !inFlight.has(key)) {
          // TTL 过期后后台静默保鲜，前台仍 0ms 瞬时返回
          void fetchPage(url, { forceRefresh: true });
        }
        return Promise.resolve(cached);
      }
    }

    const pending = inFlight.get(key);
    if (pending) return pending;

    const reqUrl = `${url.pathname}${url.search}`;
    const promise = fetch(reqUrl, {
      method: 'GET',
      credentials: 'same-origin',
      headers: {
        Accept: 'text/html,application/xhtml+xml',
      },
    })
      .then(async (res) => {
        if (res.status >= 500) return null;
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
          return null;
        }
        const htmlText = await res.text();
        const finalUrl = normalizeInternalUrl(res.url || url.href) ?? url;
        const parser = new DOMParser();
        const doc = parser.parseFromString(htmlText, 'text/html');
        const parsed = extractPageFromDocument(doc, finalUrl, false);
        if (!parsed) return null;

        // 仅 2xx 正常页面写入 LRU 缓存，404 页正常渲染但不污染缓存池
        if (res.ok) {
          setCachedPage(parsed);
          if (parsed.key !== key) {
            setCachedPage({ ...parsed, key });
          }
          if (options.prewarmStyles && parsed.inlineStyles.length > 0) {
            schedulePrewarmInlineStyles(parsed.inlineStyles);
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

  // =====================================================
  // 分层预取队列（并发 <= 2，交互意图高优直通）
  // =====================================================
  function drainLowPriorityQueue(): void {
    while (activeLowPrefetches < MAX_CONCURRENT_PREFETCH && lowPriorityQueue.length > 0) {
      const nextRaw = lowPriorityQueue.shift();
      if (!nextRaw) break;
      lowPriorityQueuedSet.delete(nextRaw);

      const url = normalizeInternalUrl(nextRaw);
      if (!url) continue;
      const key = getCacheKey(url);
      if (pageCache.has(key) || inFlight.has(key)) continue;

      activeLowPrefetches += 1;
      void fetchPage(url, { prewarmStyles: true }).finally(() => {
        activeLowPrefetches = Math.max(0, activeLowPrefetches - 1);
        drainLowPriorityQueue();
      });
    }
  }

  function prefetchUrl(raw: string | URL, priority: 'high' | 'low' = 'low'): void {
    const url = normalizeInternalUrl(raw);
    if (!url) return;
    const key = getCacheKey(url);
    const currentKey = getCacheKey(new URL(window.location.href));
    if (key === currentKey) return;

    const existing = pageCache.get(key);
    if (existing && Date.now() - existing.fetchedAt <= CACHE_TTL_MS) return;
    if (inFlight.has(key)) return;

    if (priority === 'high') {
      void fetchPage(url, { prewarmStyles: true });
      return;
    }

    if (isSaveDataEnabled()) return;
    if (lowPriorityQueuedSet.has(key)) return;
    lowPriorityQueuedSet.add(key);
    lowPriorityQueue.push(key);
    drainLowPriorityQueue();
  }

  function observeViewportLinks(): void {
    if (viewportObserver) {
      viewportObserver.disconnect();
      viewportObserver = null;
    }
    if (isSaveDataEnabled() || !('IntersectionObserver' in window)) return;

    const mainEl = document.querySelector<HTMLElement>('main.paper-main');
    if (!mainEl) return;

    const currentKey = getCacheKey(new URL(window.location.href));
    const articleCandidates: HTMLAnchorElement[] = [];
    const fallbackCandidates: HTMLAnchorElement[] = [];
    const seenKeys = new Set<string>([currentKey, ...PRIMARY_NAV_PATHS]);

    for (const anchor of Array.from(mainEl.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
      if (anchor.hasAttribute('download') || anchor.getAttribute('target') === '_blank') continue;
      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#')) continue;
      const url = normalizeInternalUrl(href);
      if (!url) continue;
      const key = getCacheKey(url);
      if (seenKeys.has(key) || pageCache.has(key)) continue;
      seenKeys.add(key);

      if (ARTICLE_PATH_RE.test(url.pathname)) {
        articleCandidates.push(anchor);
      } else if (!url.pathname.startsWith('/tags/')) {
        fallbackCandidates.push(anchor);
      }
    }

    // 优先观察站内文章链接，防止列表页大量 #标签 胶囊抢占前 6 条视口预取名额
    const candidates =
      articleCandidates.length > 0
        ? articleCandidates.slice(0, 60)
        : fallbackCandidates.slice(0, 24);

    if (candidates.length === 0) return;

    let scheduledCount = 0;
    viewportObserver = new IntersectionObserver(
      (entries, obs) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const anchor = entry.target as HTMLAnchorElement;
          obs.unobserve(anchor);
          if (scheduledCount >= VIEWPORT_PREFETCH_LIMIT) {
            obs.disconnect();
            return;
          }
          const href = anchor.getAttribute('href');
          if (href) {
            scheduledCount += 1;
            prefetchUrl(href, 'low');
          }
        }
      },
      { rootMargin: '140px 0px', threshold: 0.01 }
    );

    for (const anchor of candidates) {
      viewportObserver.observe(anchor);
    }
  }

  function scheduleViewportObserve(): void {
    window.clearTimeout(viewportScheduleTimer);
    if (viewportObserver) {
      viewportObserver.disconnect();
      viewportObserver = null;
    }
    if (isSaveDataEnabled()) return;

    // 避开首帧绘制窗口后再启动空闲视口预取，不与切页帧争抢主线程
    viewportScheduleTimer = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(() => observeViewportLinks(), { timeout: 600 });
      } else {
        observeViewportLinks();
      }
    }, 120);
  }

  function scheduleIdlePrefetch(): void {
    if (isSaveDataEnabled()) return;

    const run = () => {
      for (const path of PRIMARY_NAV_PATHS) {
        prefetchUrl(path, 'low');
      }
      observeViewportLinks();
    };

    const scheduleCallback = () => {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(run, { timeout: 2200 });
      } else {
        window.setTimeout(run, 500);
      }
    };

    if (document.readyState === 'complete') {
      scheduleCallback();
    } else {
      window.addEventListener('load', scheduleCallback, { once: true });
    }
  }

  // =====================================================
  // 顶栏朱砂红纯 GPU 滑动下划线（预测量缓存 0 FSL）+ 方向感判定
  // =====================================================
  function measureNavMetrics(): void {
    const nav = document.getElementById('site-nav');
    if (!nav) {
      navMetrics = [];
      return;
    }
    const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>('a[data-nav-href]'));
    navMetrics = links.map((link) => {
      const href = link.dataset.navHref || '/';
      const matches = (link.dataset.navMatch || href)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      return {
        link,
        href,
        matches,
        x: link.offsetLeft,
        w: link.offsetWidth,
      };
    });
  }

  function doesMetricMatch(metric: NavMetric, pathname: string): boolean {
    if (metric.href === '/') return pathname === '/';
    return metric.matches.some((prefix) => pathname.startsWith(prefix));
  }

  function syncNavIndicator(pathname: string, animate: boolean, remeasure = false): void {
    const nav = document.getElementById('site-nav');
    const indicator = document.getElementById('site-nav-indicator');
    if (!nav || !indicator) return;

    if (remeasure || navMetrics.length === 0) {
      measureNavMetrics();
    }

    let activeMetric: NavMetric | null = null;
    for (const metric of navMetrics) {
      const active = doesMetricMatch(metric, pathname);
      metric.link.classList.toggle('is-active', active);
      if (active) {
        metric.link.setAttribute('aria-current', 'page');
        activeMetric = metric;
      } else {
        metric.link.removeAttribute('aria-current');
      }
    }

    if (!activeMetric || activeMetric.w <= 0) {
      indicator.style.opacity = '0';
      return;
    }

    const targetTransform = `translate3d(${activeMetric.x}px, 0, 0) scaleX(${activeMetric.w})`;
    if (!animate || isReducedMotion()) {
      indicator.style.transition = 'none';
      indicator.style.transform = targetTransform;
      indicator.style.opacity = '1';
      // 仅在无动画校准（首屏/resize/字体加载）时同步提交帧
      void indicator.offsetWidth;
      indicator.style.transition = '';
    } else {
      indicator.style.transform = targetTransform;
      indicator.style.opacity = '1';
    }

    if (nav.dataset.indicatorReady !== 'true') {
      nav.dataset.indicatorReady = 'true';
    }
  }

  // =====================================================
  // 冷门未命中路由 2px 朱砂加载微光条
  // =====================================================
  function startLoadingBar(): void {
    const bar = document.getElementById('route-loading-bar');
    if (!bar) return;
    window.clearTimeout(loadingShowTimer);
    window.clearTimeout(loadingHideTimer);
    loadingShowTimer = window.setTimeout(() => {
      bar.dataset.state = 'loading';
    }, 80);
  }

  function finishLoadingBar(): void {
    const bar = document.getElementById('route-loading-bar');
    window.clearTimeout(loadingShowTimer);
    window.clearTimeout(loadingHideTimer);
    if (!bar) return;

    if (bar.dataset.state === 'loading') {
      bar.dataset.state = 'finishing';
      loadingHideTimer = window.setTimeout(() => {
        bar.dataset.state = 'idle';
      }, 220);
    } else {
      bar.dataset.state = 'idle';
    }
  }

  // =====================================================
  // 静态样式表与 Vite module / 文章互动内联脚本去重按需执行
  // =====================================================
  async function ensureStylesheets(urls: string[]): Promise<void> {
    const missing = urls.filter((href) => !loadedStylesheets.has(href));
    if (missing.length === 0) return;

    await Promise.all(
      missing.map(
        (href) =>
          new Promise<void>((resolve) => {
            loadedStylesheets.add(href);
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = href;
            const done = () => resolve();
            link.addEventListener('load', done, { once: true });
            link.addEventListener('error', done, { once: true });
            window.setTimeout(done, 1500);
            document.head.appendChild(link);
          })
      )
    );
  }

  async function ensureModuleScripts(urls: string[]): Promise<void> {
    const missing = urls.filter((src) => !loadedModules.has(src));
    if (missing.length === 0) return;

    await Promise.all(
      missing.map(
        (src) =>
          new Promise<void>((resolve) => {
            loadedModules.add(src);
            const script = document.createElement('script');
            script.type = 'module';
            script.src = src;
            const done = () => resolve();
            script.addEventListener('load', done, { once: true });
            script.addEventListener('error', done, { once: true });
            window.setTimeout(done, 3000);
            document.head.appendChild(script);
          })
      )
    );
  }

  function ensureInlineModuleScripts(
    entries: Array<{ code: string; compiled: (() => void) | null }>
  ): void {
    for (const entry of entries) {
      if (!entry.code || loadedInlineModules.has(entry.code)) continue;
      loadedInlineModules.add(entry.code);
      if (entry.compiled) {
        try {
          entry.compiled();
          continue;
        } catch {
          // 回退原生 <script type="module"> 执行
        }
      }
      const script = document.createElement('script');
      script.type = 'module';
      script.textContent = entry.code;
      document.head.appendChild(script);
    }
  }

  function cleanupPageClassicScripts(): void {
    if (inlineClassicRaf1) {
      cancelAnimationFrame(inlineClassicRaf1);
      inlineClassicRaf1 = 0;
    }
    if (inlineClassicRaf2) {
      cancelAnimationFrame(inlineClassicRaf2);
      inlineClassicRaf2 = 0;
    }
    if (activePageScriptScope) {
      const scope = activePageScriptScope;
      activePageScriptScope = null;
      scope.cleanup();
    }
  }

  function runPageClassicScripts(sources: string[]): void {
    if (sources.length === 0) return;
    if (!activePageScriptScope) {
      activePageScriptScope = createPageScriptScope();
    }
    for (const code of sources) {
      try {
        activePageScriptScope.run(code);
      } catch (err) {
        console.error('[instant-router] page script error:', err);
      }
    }
  }

  function scheduleInlineClassicScripts(sources: string[], navId: number): void {
    if (inlineClassicRaf1) {
      cancelAnimationFrame(inlineClassicRaf1);
      inlineClassicRaf1 = 0;
    }
    if (inlineClassicRaf2) {
      cancelAnimationFrame(inlineClassicRaf2);
      inlineClassicRaf2 = 0;
    }
    if (sources.length === 0) return;
    // 延后两帧初始化文章互动 SVG 图解，让出切页首帧 F0/F1，消除长文首帧 Long Task
    inlineClassicRaf1 = requestAnimationFrame(() => {
      inlineClassicRaf1 = 0;
      inlineClassicRaf2 = requestAnimationFrame(() => {
        inlineClassicRaf2 = 0;
        if (navId !== currentNavId) return;
        runPageClassicScripts(sources);
      });
    });
  }

  function scheduleFragmentReplenish(page: CachedPage): void {
    const replenish = () => {
      if (!page.preparedFragment) {
        page.preparedFragment = page.mainTemplate.content.cloneNode(true) as DocumentFragment;
      }
    };
    window.setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(replenish, { timeout: 1000 });
      } else {
        replenish();
      }
    }, 650);
  }

  // =====================================================
  // 元数据、壳层属性与滚动恢复
  // =====================================================
  function syncHeadMetadata(page: CachedPage): void {
    if (document.title !== page.title) {
      document.title = page.title;
    }

    const descMeta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (descMeta && descMeta.getAttribute('content') !== page.description) {
      descMeta.setAttribute('content', page.description);
    }

    const ogTitle = document.querySelector<HTMLMetaElement>('meta[property="og:title"]');
    if (ogTitle && ogTitle.getAttribute('content') !== page.title) {
      ogTitle.setAttribute('content', page.title);
    }

    const ogDesc = document.querySelector<HTMLMetaElement>('meta[property="og:description"]');
    if (ogDesc && ogDesc.getAttribute('content') !== page.description) {
      ogDesc.setAttribute('content', page.description);
    }

    const canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonicalLink && canonicalLink.getAttribute('href') !== page.canonical) {
      canonicalLink.setAttribute('href', page.canonical);
    }

    const ogUrl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
    if (ogUrl && ogUrl.getAttribute('content') !== page.canonical) {
      ogUrl.setAttribute('content', page.canonical);
    }
  }

  function syncHeaderScrolled(scrolled: boolean): void {
    if (!siteHeaderEl) siteHeaderEl = document.getElementById('site-header');
    if (!siteHeaderEl) return;
    const next = scrolled ? 'true' : 'false';
    if (siteHeaderEl.dataset.headerScrolled !== next) {
      siteHeaderEl.dataset.headerScrolled = next;
    }
  }

  function initHeaderScrollObserver(): void {
    siteHeaderEl = document.getElementById('site-header');
    const sentinel = document.getElementById('header-scroll-sentinel');
    syncHeaderScrolled(window.scrollY > 48);
    if (!sentinel || !('IntersectionObserver' in window)) return;

    const headerObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        syncHeaderScrolled(!entry.isIntersecting);
      },
      { threshold: 0 }
    );
    headerObserver.observe(sentinel);
  }

  function syncShellAttributes(page: CachedPage): void {
    const root = document.documentElement;
    if (root.dataset.pageType !== page.pageType) {
      root.dataset.pageType = page.pageType;
    }

    const paperStage = document.querySelector<HTMLElement>('.paper-stage');
    if (paperStage) {
      paperStage.classList.toggle('paper-stage--wide', page.wide);
      paperStage.classList.toggle('paper-stage--standard', !page.wide);
      paperStage.classList.toggle('paper-stage--home', page.isHome);
    }

    const paperSheet = document.querySelector<HTMLElement>('.paper-sheet');
    if (paperSheet) {
      paperSheet.classList.toggle('paper-sheet--wide', page.wide);
      paperSheet.classList.toggle('paper-sheet--standard', !page.wide);
    }

    const bookplateStage = document.querySelector<HTMLElement>('.rem-bookplate-stage');
    if (
      bookplateStage &&
      bookplateStage.getAttribute('data-bookplate-layout') !== page.bookplateLayout
    ) {
      bookplateStage.setAttribute('data-bookplate-layout', page.bookplateLayout);
    }

    const progressBar = document.getElementById('reading-progress');
    if (progressBar) {
      const nextVal = page.showReadingProgress ? 'true' : 'false';
      if (progressBar.dataset.readingProgress !== nextVal) {
        progressBar.dataset.readingProgress = nextVal;
      }
      if (!page.showReadingProgress) {
        progressBar.style.transform = '';
      }
    }

    if (!backToTopEl) backToTopEl = document.getElementById('back-to-top');
    if (backToTopEl) {
      const nextEnabled = page.showReadingProgress ? 'true' : 'false';
      if (backToTopEl.dataset.enabled !== nextEnabled) {
        backToTopEl.dataset.enabled = nextEnabled;
      }
      if (!page.showReadingProgress && backToTopEl.dataset.visible !== 'false') {
        backToTopEl.dataset.visible = 'false';
      }
    }
  }

  function scrollToHashTarget(hash: string, smooth: boolean): boolean {
    if (!hash || hash === '#') return false;
    let id = hash.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {}
    const target = document.getElementById(id);
    if (!target) return false;
    target.scrollIntoView({
      behavior: smooth && !isReducedMotion() ? 'smooth' : 'auto',
      block: 'start',
    });
    return true;
  }

  // =====================================================
  // 核心导航入口（0ms 缓存命中 / 0 FSL 读写分离 / 0 提层瞬切）
  // =====================================================
  async function navigate(
    rawTarget: string | URL,
    options: {
      replace?: boolean;
      isPopState?: boolean;
      savedScrollY?: number;
      hasSavedScroll?: boolean;
    } = {}
  ): Promise<void> {
    const targetUrl = normalizeInternalUrl(rawTarget);
    if (!targetUrl) {
      if (typeof rawTarget === 'string') window.location.assign(rawTarget);
      return;
    }

    // 读阶段前置（零 DOM 写入前读取 window.scrollY，彻底消除 FSL #1 / #2）
    const prevScrollY = window.scrollY;

    const fromUrlStr = currentPageUrl || window.location.href;
    const fromUrl = new URL(fromUrlStr);
    const fromKey = currentPageKey || getCacheKey(fromUrl);
    const toKey = getCacheKey(targetUrl);

    // 同页内切换（含 popstate 同页 #hash 前进/后退）：仅处理滚动恢复或锚点定位，绝不重建 <main> DOM
    if (fromKey === toKey) {
      if (options.isPopState) {
        currentPageUrl = targetUrl.href;
        if (options.hasSavedScroll && typeof options.savedScrollY === 'number') {
          window.scrollTo({ top: options.savedScrollY, behavior: 'instant' as ScrollBehavior });
          syncHeaderScrolled(options.savedScrollY > 48);
        } else if (targetUrl.hash) {
          if (!scrollToHashTarget(targetUrl.hash, false)) {
            window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
          }
          syncHeaderScrolled(window.scrollY > 48);
        } else {
          window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
          syncHeaderScrolled(false);
        }
        return;
      }

      if (targetUrl.hash) {
        if (currentHistoryIdx >= 0) {
          saveScrollPosition(currentHistoryIdx, prevScrollY);
        }
        scrollToHashTarget(targetUrl.hash, true);
        if (fromUrl.hash !== targetUrl.hash) {
          const nextIdx = nextHistoryIdx++;
          currentHistoryIdx = nextIdx;
          currentPageUrl = targetUrl.href;
          try {
            history.pushState(
              { __instantRouter: true, idx: nextIdx, url: targetUrl.href } satisfies InstantHistoryState,
              '',
              targetUrl.pathname + targetUrl.search + targetUrl.hash
            );
          } catch {}
        }
      } else if (prevScrollY > 4) {
        window.scrollTo({ top: 0, behavior: isReducedMotion() ? 'auto' : 'smooth' });
      }
      return;
    }

    const navId = ++currentNavId;

    if (!options.isPopState && currentHistoryIdx >= 0) {
      saveScrollPosition(currentHistoryIdx, prevScrollY);
    }

    const cached = getCachedPage(toKey);
    const shouldResetTop =
      (!options.isPopState && !targetUrl.hash) ||
      (Boolean(options.isPopState) && (options.savedScrollY ?? 0) === 0);

    // 命中缓存且需置顶时，在任何 DOM 写入之前（布局仍洁净）先完成 scrollTo(0, 0)，彻底消灭写后同步布局！
    let preScrolledToTop = false;
    if (cached && shouldResetTop && prevScrollY !== 0) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      preScrolledToTop = true;
    }

    // 点击第 1 帧（0ms）基于预缓存坐标立即响应顶栏朱砂红滑动指示条（0 FSL）！
    syncNavIndicator(targetUrl.pathname, true);

    let page: CachedPage | null = cached ?? null;

    if (!page) {
      startLoadingBar();
      page = await fetchPage(targetUrl);
      if (navId !== currentNavId) return;
      finishLoadingBar();
    } else if (Date.now() - page.fetchedAt > CACHE_TTL_MS) {
      // 命中但超 5 分钟 TTL：0ms 渲染旧版，后台静默保鲜
      void fetchPage(targetUrl, { forceRefresh: true });
    }

    if (navId !== currentNavId) return;

    if (!page) {
      // 非标准页面（如重定向页或网络异常）：安全回退原生跳转
      window.location.assign(targetUrl.href);
      return;
    }

    const mainEl = document.querySelector<HTMLElement>('main.paper-main');
    if (!mainEl) {
      window.location.assign(targetUrl.href);
      return;
    }

    // 冷门未命中走异步 fetch 返回后布局已洁净，在此刻（换 DOM 前）完成置顶
    if (!preScrolledToTop && shouldResetTop && window.scrollY !== 0) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      preScrolledToTop = true;
    }

    // ===== 以下进入纯写入批处理阶段（常规切页零 layout read） =====

    // 1. 清理旧页受管经典脚本监听与定时器，并派发 astro:before-swap（清理旧页 TOC、关闭弹窗/灯箱、保活背景视频）
    cleanupPageClassicScripts();
    document.dispatchEvent(
      new CustomEvent('astro:before-swap', {
        detail: { from: fromUrl.href, to: targetUrl.href },
      })
    );

    // 2. 确保目标页外链样式与去重内联样式已驻留 <head>
    if (page.stylesheets.some((href) => !loadedStylesheets.has(href))) {
      await ensureStylesheets(page.stylesheets);
      if (navId !== currentNavId) return;
    }
    if (page.inlineStyles.length > 0) {
      ensureInlineStyles(page.inlineStyles);
    }

    // 3. 更新地址栏历史与当前页路由快照（popstate 不重推，仅记录内存索引 idx）
    const nextAddress = `${page.finalUrl}${targetUrl.hash}`;
    const resolvedNextUrl = new URL(nextAddress, window.location.origin);
    currentPageKey = getCacheKey(resolvedNextUrl);
    currentPageUrl = resolvedNextUrl.href;
    if (!options.isPopState) {
      if (options.replace) {
        try {
          history.replaceState(
            {
              __instantRouter: true,
              idx: currentHistoryIdx,
              url: resolvedNextUrl.href,
            } satisfies InstantHistoryState,
            '',
            nextAddress
          );
        } catch {}
      } else {
        const nextIdx = nextHistoryIdx++;
        currentHistoryIdx = nextIdx;
        try {
          history.pushState(
            {
              __instantRouter: true,
              idx: nextIdx,
              url: resolvedNextUrl.href,
            } satisfies InstantHistoryState,
            '',
            nextAddress
          );
        } catch {}
      }
    }

    // 4. 原地同步 <head> 元数据、壳层类、顶栏激活态与双态吸顶属性（下沉至 #site-header）
    syncHeadMetadata(page);
    syncShellAttributes(page);
    const finalPath = resolvedNextUrl.pathname;
    if (finalPath !== targetUrl.pathname) {
      syncNavIndicator(finalPath, true);
    }
    if (shouldResetTop) {
      syncHeaderScrolled(false);
    }

    // 5. 原地替换 <main class="paper-main"> 内部节点：直接消费预克隆 Fragment，0ms 瞬切零整树提层！
    const nextFragment =
      page.preparedFragment ?? (page.mainTemplate.content.cloneNode(true) as DocumentFragment);
    page.preparedFragment = null;
    mainEl.replaceChildren(nextFragment);
    scheduleFragmentReplenish(page);

    // 6. 仅前进/后退非零滚动恢复或 #hash 锚点定位在换芯后执行
    if (options.isPopState && typeof options.savedScrollY === 'number' && options.savedScrollY > 0) {
      window.scrollTo({ top: options.savedScrollY, behavior: 'instant' as ScrollBehavior });
      syncHeaderScrolled(options.savedScrollY > 48);
    } else if (!options.isPopState && targetUrl.hash) {
      if (!scrollToHashTarget(targetUrl.hash, false)) {
        if (prevScrollY !== 0) {
          window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        }
        syncHeaderScrolled(false);
      } else {
        syncHeaderScrolled(window.scrollY > 48);
      }
    }

    // 7. 派发 astro:after-swap
    document.dispatchEvent(
      new CustomEvent('astro:after-swap', {
        detail: { from: fromUrl.href, to: targetUrl.href },
      })
    );

    // 8. 文章内联互动 SVG 图解脚本延后 2 帧在页面隔离作用域中初始化，切离时自动卸载监听与定时器
    scheduleInlineClassicScripts(page.inlineClassicScripts, navId);

    // 9. 动态去重加载新页面首次引入的 Vite module 脚本（外链 + Astro 内联模块）
    ensureInlineModuleScripts(page.inlineModuleScripts);
    if (page.moduleScripts.some((src) => !loadedModules.has(src))) {
      await ensureModuleScripts(page.moduleScripts);
      if (navId !== currentNavId) return;
    }

    // 10. 派发 astro:page-load 并空闲观察新页面视口内链接继续静默预取
    document.dispatchEvent(
      new CustomEvent('astro:page-load', {
        detail: { from: fromUrl.href, to: targetUrl.href },
      })
    );

    scheduleViewportObserve();
  }

  // =====================================================
  // 事件拦截与交互意图预取
  // =====================================================
  function findRoutableAnchor(target: EventTarget | null): HTMLAnchorElement | null {
    if (!(target instanceof Element)) return null;
    const anchor = target.closest<HTMLAnchorElement>('a[href]');
    if (!anchor) return null;
    if (anchor.hasAttribute('download')) return null;
    if (anchor.hasAttribute('data-no-instant') || anchor.hasAttribute('data-astro-reload')) {
      return null;
    }
    const targetAttr = anchor.getAttribute('target');
    if (targetAttr && targetAttr !== '_self') return null;

    const rawHref = anchor.getAttribute('href');
    if (
      !rawHref ||
      rawHref.startsWith('mailto:') ||
      rawHref.startsWith('tel:') ||
      rawHref.startsWith('javascript:')
    ) {
      return null;
    }
    return anchor;
  }

  document.addEventListener('click', (e) => {
    if (e.defaultPrevented) return;
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

    const anchor = findRoutableAnchor(e.target);
    if (!anchor) return;

    const rawHref = anchor.getAttribute('href') || '';
    if (rawHref.startsWith('#')) {
      const prevY = window.scrollY;
      const hashUrl = new URL(rawHref, window.location.href);
      if (scrollToHashTarget(rawHref, true)) {
        e.preventDefault();
        if (currentHistoryIdx >= 0) {
          saveScrollPosition(currentHistoryIdx, prevY);
        }
        if (window.location.hash !== hashUrl.hash) {
          const nextIdx = nextHistoryIdx++;
          currentHistoryIdx = nextIdx;
          currentPageUrl = hashUrl.href;
          try {
            history.pushState(
              { __instantRouter: true, idx: nextIdx, url: hashUrl.href } satisfies InstantHistoryState,
              '',
              hashUrl.pathname + hashUrl.search + hashUrl.hash
            );
          } catch {}
        }
      }
      return;
    }

    const url = normalizeInternalUrl(anchor.href);
    if (!url) return;

    e.preventDefault();
    void navigate(url);
  });

  // pointerover / focusin / pointerdown / touchstart 立即高优预取，共享 inFlight Promise
  document.addEventListener(
    'pointerover',
    (e) => {
      if (e.pointerType === 'touch') return;
      const anchor = findRoutableAnchor(e.target);
      if (!anchor) return;
      const rawHref = anchor.getAttribute('href') || '';
      if (rawHref.startsWith('#')) return;
      prefetchUrl(anchor.href, 'high');
    },
    { passive: true }
  );

  document.addEventListener('focusin', (e) => {
    const anchor = findRoutableAnchor(e.target);
    if (!anchor) return;
    const rawHref = anchor.getAttribute('href') || '';
    if (rawHref.startsWith('#')) return;
    prefetchUrl(anchor.href, 'high');
  });

  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0) return;
      const anchor = findRoutableAnchor(e.target);
      if (!anchor) return;
      const rawHref = anchor.getAttribute('href') || '';
      if (rawHref.startsWith('#')) return;
      prefetchUrl(anchor.href, 'high');
    },
    { passive: true }
  );

  document.addEventListener(
    'touchstart',
    (e) => {
      const anchor = findRoutableAnchor(e.target);
      if (!anchor) return;
      const rawHref = anchor.getAttribute('href') || '';
      if (rawHref.startsWith('#')) return;
      prefetchUrl(anchor.href, 'high');
    },
    { passive: true }
  );

  // 浏览器前进 / 后退精确恢复（纯内存 Map 查表，滚动期间 0 次 history.replaceState 轰炸）
  window.addEventListener('popstate', (e) => {
    const state = e.state as InstantHistoryState | null;
    const hasRouterIdx = Boolean(state?.__instantRouter && typeof state.idx === 'number');
    const targetIdx = hasRouterIdx ? (state!.idx as number) : -1;
    if (currentHistoryIdx >= 0 && targetIdx !== currentHistoryIdx) {
      saveScrollPosition(currentHistoryIdx, window.scrollY);
    }
    currentHistoryIdx = targetIdx;
    const hasSavedScroll = hasRouterIdx && scrollPositions.has(targetIdx);
    const savedScrollY = hasSavedScroll ? (scrollPositions.get(targetIdx) ?? 0) : 0;
    void navigate(window.location.href, { isPopState: true, savedScrollY, hasSavedScroll });
  });

  document.addEventListener('astro:before-swap', cleanupPageClassicScripts);

  // 顶栏滑动下划线响应视口尺寸变化与 WebFont 就绪重算
  let navResizeTimer = 0;
  window.addEventListener(
    'resize',
    () => {
      window.clearTimeout(navResizeTimer);
      navResizeTimer = window.setTimeout(() => {
        syncNavIndicator(window.location.pathname, false, true);
      }, 80);
    },
    { passive: true }
  );

  if (document.fonts && typeof document.fonts.ready?.then === 'function') {
    document.fonts.ready.then(() => {
      syncNavIndicator(window.location.pathname, false, true);
    });
  }

  // =====================================================
  // 启动初始化：缓存当前首屏页 + 定位滑动下划线 + 安排空闲预取
  // =====================================================
  recordInitialAssets();

  const initialUrl = normalizeInternalUrl(window.location.href);
  currentPageUrl = window.location.href;
  currentPageKey = initialUrl
    ? getCacheKey(initialUrl)
    : getCacheKey(new URL(window.location.href));

  if (initialUrl) {
    const initialPage = extractPageFromDocument(document, initialUrl, true);
    if (initialPage) {
      setCachedPage(initialPage);
    }
  }

  // 首屏直达互动文章页：在受管页面作用域中启动构建期标记的 application/x-page-script，切离时自动清理
  const liveMainEl = document.querySelector<HTMLElement>('main.paper-main');
  if (liveMainEl) {
    const initialPageScripts: string[] = [];
    const deferredScripts = Array.from(
      liveMainEl.querySelectorAll<HTMLScriptElement>(
        'script[type="application/x-page-script"]:not([src])'
      )
    );
    for (const sc of deferredScripts) {
      const code = (sc.textContent || '').trim();
      if (code) initialPageScripts.push(code);
      sc.remove();
    }
    if (initialPageScripts.length > 0) {
      runPageClassicScripts(initialPageScripts);
    }
  }

  const existingState = history.state as InstantHistoryState | null;
  if (existingState?.__instantRouter && typeof existingState.idx === 'number') {
    currentHistoryIdx = existingState.idx;
    nextHistoryIdx = Math.max(nextHistoryIdx, currentHistoryIdx + 1);
  } else {
    currentHistoryIdx = 0;
    nextHistoryIdx = 1;
    try {
      history.replaceState(
        {
          __instantRouter: true,
          idx: currentHistoryIdx,
          url: window.location.href,
        } satisfies InstantHistoryState,
        '',
        window.location.href
      );
    } catch {}
  }

  initHeaderScrollObserver();
  syncNavIndicator(window.location.pathname, false, true);
  scheduleIdlePrefetch();

  win.__instantRouter = {
    navigate: (url, opts) => navigate(url, opts),
    prefetch: (url, priority) => prefetchUrl(url, priority),
    getCacheSize: () => pageCache.size,
  };
}
