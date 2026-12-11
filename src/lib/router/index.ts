/**
 * 0ms 内存级局部静态路由器主入口（彻底替代 Astro <ClientRouter /> 与 startViewTransition）
 */
import { prefersReducedMotion } from '../dom-utils.ts';
import { createAssetManager, type AssetManager } from './assets.ts';
import {
  createPageCacheStore,
  extractPageFromDocument,
  scheduleFragmentReplenish,
  type PageCacheStore,
} from './cache.ts';
import { CACHE_TTL_MS, getCacheKey, normalizeInternalUrl } from './config.ts';
import { createPageScriptRunner, type PageScriptRunner } from './page-scripts.ts';
import { createPrefetcher, type Prefetcher } from './prefetch.ts';
import {
  createLoadingBarController,
  scrollToHashTarget,
  syncHeadMetadata,
  syncShellAttributes,
} from './shell-sync.ts';
import type {
  CachedPage,
  InstantHistoryState,
  InstantRouterWindow,
  NavigateOptions,
} from './types.ts';

interface RouterRuntime {
  assets: AssetManager;
  cache: PageCacheStore;
  prefetcher: Prefetcher;
  loadingBar: ReturnType<typeof createLoadingBarController>;
  pageScripts: PageScriptRunner;
  currentNavId: number;
  currentHistoryIdx: number;
  nextHistoryIdx: number;
  currentPageKey: string;
  currentPageUrl: string;
}

function findRoutableAnchor(target: EventTarget | null): HTMLAnchorElement | null {
  if (!(target instanceof Element)) return null;
  const anchor = target.closest<HTMLAnchorElement>('a[href]');
  if (!anchor || anchor.hasAttribute('download')) return null;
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

function emitWillNavigate(pathname: string, animate = true): void {
  document.dispatchEvent(
    new CustomEvent('router:will-navigate', { detail: { pathname, animate } })
  );
}

function emitScrolled(scrollY: number): void {
  document.dispatchEvent(
    new CustomEvent('router:scrolled', { detail: { scrolled: scrollY > 48, scrollY } })
  );
}

function pushOrReplaceHistory(
  mode: 'push' | 'replace',
  idx: number,
  url: string,
  address: string
): void {
  const state: InstantHistoryState = { __instantRouter: true, idx, url };
  try {
    if (mode === 'replace') history.replaceState(state, '', address);
    else history.pushState(state, '', address);
  } catch {}
}

function handleSamePageNavigation(
  rt: RouterRuntime,
  fromUrl: URL,
  targetUrl: URL,
  prevScrollY: number,
  options: NavigateOptions
): void {
  if (options.isPopState) {
    rt.currentPageUrl = targetUrl.href;
    if (options.hasSavedScroll && typeof options.savedScrollY === 'number') {
      window.scrollTo({ top: options.savedScrollY, behavior: 'instant' as ScrollBehavior });
      emitScrolled(options.savedScrollY);
    } else if (targetUrl.hash) {
      if (!scrollToHashTarget(targetUrl.hash, false)) {
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
      emitScrolled(window.scrollY);
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      emitScrolled(0);
    }
    return;
  }

  if (targetUrl.hash) {
    if (rt.currentHistoryIdx >= 0) rt.cache.saveScroll(rt.currentHistoryIdx, prevScrollY);
    scrollToHashTarget(targetUrl.hash, true);
    if (fromUrl.hash !== targetUrl.hash) {
      const nextIdx = rt.nextHistoryIdx++;
      rt.currentHistoryIdx = nextIdx;
      rt.currentPageUrl = targetUrl.href;
      pushOrReplaceHistory(
        'push',
        nextIdx,
        targetUrl.href,
        targetUrl.pathname + targetUrl.search + targetUrl.hash
      );
    }
  } else if (prevScrollY > 4) {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }
}

async function navigateRuntime(
  rt: RouterRuntime,
  rawTarget: string | URL,
  options: NavigateOptions = {}
): Promise<void> {
  const targetUrl = normalizeInternalUrl(rawTarget);
  if (!targetUrl) {
    if (typeof rawTarget === 'string') window.location.assign(rawTarget);
    return;
  }

  // 读阶段前置（零 DOM 写入前读取 window.scrollY，彻底消除 FSL）
  const prevScrollY = window.scrollY;
  const fromUrl = new URL(rt.currentPageUrl || window.location.href);
  const fromKey = rt.currentPageKey || getCacheKey(fromUrl);
  const toKey = getCacheKey(targetUrl);

  if (fromKey === toKey) {
    handleSamePageNavigation(rt, fromUrl, targetUrl, prevScrollY, options);
    return;
  }

  const navId = ++rt.currentNavId;
  if (!options.isPopState && rt.currentHistoryIdx >= 0) {
    rt.cache.saveScroll(rt.currentHistoryIdx, prevScrollY);
  }

  const cached = rt.cache.get(toKey);
  const shouldResetTop =
    (!options.isPopState && !targetUrl.hash) ||
    (Boolean(options.isPopState) && (options.savedScrollY ?? 0) === 0);

  let preScrolledToTop = false;
  if (cached && shouldResetTop && prevScrollY !== 0) {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    preScrolledToTop = true;
  }

  // 点击第 1 帧通知顶栏控制器滑动指示条（0 FSL）
  emitWillNavigate(targetUrl.pathname, true);

  let page: CachedPage | null = cached ?? null;
  if (!page) {
    rt.loadingBar.start();
    page = await rt.cache.fetchPage(targetUrl);
    if (navId !== rt.currentNavId) return;
    rt.loadingBar.finish();
  } else if (Date.now() - page.fetchedAt > CACHE_TTL_MS) {
    void rt.cache.fetchPage(targetUrl, { forceRefresh: true });
  }

  if (navId !== rt.currentNavId) return;
  const mainEl = document.querySelector<HTMLElement>('main.paper-main');
  if (!page || !mainEl) {
    window.location.assign(targetUrl.href);
    return;
  }

  if (!preScrolledToTop && shouldResetTop && window.scrollY !== 0) {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }

  // ===== 纯写入批处理阶段 =====
  rt.pageScripts.cleanup();
  const swapDetail = { from: fromUrl.href, to: targetUrl.href };
  document.dispatchEvent(new CustomEvent('astro:before-swap', { detail: swapDetail }));

  if (rt.assets.hasMissingStylesheets(page.stylesheets)) {
    await rt.assets.ensureStylesheets(page.stylesheets);
    if (navId !== rt.currentNavId) return;
  }
  if (page.inlineStyles.length > 0) {
    rt.assets.ensureInlineStyles(page.inlineStyles);
  }

  const nextAddress = `${page.finalUrl}${targetUrl.hash}`;
  const resolvedNextUrl = new URL(nextAddress, window.location.origin);
  rt.currentPageKey = getCacheKey(resolvedNextUrl);
  rt.currentPageUrl = resolvedNextUrl.href;
  if (!options.isPopState) {
    if (options.replace) {
      pushOrReplaceHistory('replace', rt.currentHistoryIdx, resolvedNextUrl.href, nextAddress);
    } else {
      const nextIdx = rt.nextHistoryIdx++;
      rt.currentHistoryIdx = nextIdx;
      pushOrReplaceHistory('push', nextIdx, resolvedNextUrl.href, nextAddress);
    }
  }

  syncHeadMetadata(page);
  syncShellAttributes(page);
  if (resolvedNextUrl.pathname !== targetUrl.pathname) {
    emitWillNavigate(resolvedNextUrl.pathname, true);
  }
  if (shouldResetTop) emitScrolled(0);

  const nextFragment =
    page.preparedFragment ?? (page.mainTemplate.content.cloneNode(true) as DocumentFragment);
  page.preparedFragment = null;
  mainEl.replaceChildren(nextFragment);
  scheduleFragmentReplenish(page);

  if (options.isPopState && typeof options.savedScrollY === 'number' && options.savedScrollY > 0) {
    window.scrollTo({ top: options.savedScrollY, behavior: 'instant' as ScrollBehavior });
    emitScrolled(options.savedScrollY);
  } else if (!options.isPopState && targetUrl.hash) {
    if (!scrollToHashTarget(targetUrl.hash, false)) {
      if (prevScrollY !== 0) {
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
      emitScrolled(0);
    } else {
      emitScrolled(window.scrollY);
    }
  }

  document.dispatchEvent(new CustomEvent('astro:after-swap', { detail: swapDetail }));
  rt.pageScripts.scheduleDeferred(page.inlineClassicScripts, () => navId === rt.currentNavId);

  rt.assets.ensureInlineModuleScripts(page.inlineModuleScripts);
  if (rt.assets.hasMissingModules(page.moduleScripts)) {
    await rt.assets.ensureModuleScripts(page.moduleScripts);
    if (navId !== rt.currentNavId) return;
  }

  document.dispatchEvent(new CustomEvent('astro:page-load', { detail: swapDetail }));
  rt.prefetcher.scheduleViewportObserve();
}

function bindNavigationEvents(rt: RouterRuntime): void {
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return;
    }
    const anchor = findRoutableAnchor(e.target);
    if (!anchor) return;

    const rawHref = anchor.getAttribute('href') || '';
    if (rawHref.startsWith('#')) {
      const prevY = window.scrollY;
      const hashUrl = new URL(rawHref, window.location.href);
      if (scrollToHashTarget(rawHref, true)) {
        e.preventDefault();
        if (rt.currentHistoryIdx >= 0) rt.cache.saveScroll(rt.currentHistoryIdx, prevY);
        if (window.location.hash !== hashUrl.hash) {
          const nextIdx = rt.nextHistoryIdx++;
          rt.currentHistoryIdx = nextIdx;
          rt.currentPageUrl = hashUrl.href;
          pushOrReplaceHistory(
            'push',
            nextIdx,
            hashUrl.href,
            hashUrl.pathname + hashUrl.search + hashUrl.hash
          );
        }
      }
      return;
    }

    const url = normalizeInternalUrl(anchor.href);
    if (!url) return;
    e.preventDefault();
    void navigateRuntime(rt, url);
  });

  const prefetchAnchor = (target: EventTarget | null) => {
    const anchor = findRoutableAnchor(target);
    if (!anchor) return;
    const rawHref = anchor.getAttribute('href') || '';
    if (!rawHref.startsWith('#')) rt.prefetcher.prefetchUrl(anchor.href, 'high');
  };

  document.addEventListener(
    'pointerover',
    (e) => {
      if (e.pointerType !== 'touch') prefetchAnchor(e.target);
    },
    { passive: true }
  );
  document.addEventListener('focusin', (e) => prefetchAnchor(e.target));
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button === 0) prefetchAnchor(e.target);
    },
    { passive: true }
  );
  document.addEventListener('touchstart', (e) => prefetchAnchor(e.target), { passive: true });

  window.addEventListener('popstate', (e) => {
    const state = e.state as InstantHistoryState | null;
    const hasRouterIdx = Boolean(state?.__instantRouter && typeof state.idx === 'number');
    const targetIdx = hasRouterIdx ? (state!.idx as number) : -1;
    if (rt.currentHistoryIdx >= 0 && targetIdx !== rt.currentHistoryIdx) {
      rt.cache.saveScroll(rt.currentHistoryIdx, window.scrollY);
    }
    rt.currentHistoryIdx = targetIdx;
    const hasSavedScroll = hasRouterIdx && rt.cache.hasScroll(targetIdx);
    const savedScrollY = hasSavedScroll ? rt.cache.getScroll(targetIdx) : 0;
    void navigateRuntime(rt, window.location.href, {
      isPopState: true,
      savedScrollY,
      hasSavedScroll,
    });
  });

  document.addEventListener('astro:before-swap', () => rt.pageScripts.cleanup());
}

function bootInitialPage(rt: RouterRuntime): void {
  rt.assets.recordInitialAssets();
  const initialUrl = normalizeInternalUrl(window.location.href);
  rt.currentPageUrl = window.location.href;
  rt.currentPageKey = initialUrl
    ? getCacheKey(initialUrl)
    : getCacheKey(new URL(window.location.href));

  if (initialUrl) {
    const initialPage = extractPageFromDocument(document, initialUrl, true);
    if (initialPage) rt.cache.set(initialPage);
  }

  const liveMainEl = document.querySelector<HTMLElement>('main.paper-main');
  if (liveMainEl) {
    const initialScripts: string[] = [];
    for (const sc of Array.from(
      liveMainEl.querySelectorAll<HTMLScriptElement>(
        'script[type="application/x-page-script"]:not([src])'
      )
    )) {
      const code = (sc.textContent || '').trim();
      if (code) initialScripts.push(code);
      sc.remove();
    }
    if (initialScripts.length > 0) {
      rt.pageScripts.runNow(initialScripts);
    }
  }

  const existingState = history.state as InstantHistoryState | null;
  if (existingState?.__instantRouter && typeof existingState.idx === 'number') {
    rt.currentHistoryIdx = existingState.idx;
    rt.nextHistoryIdx = Math.max(rt.nextHistoryIdx, rt.currentHistoryIdx + 1);
  } else {
    rt.currentHistoryIdx = 0;
    rt.nextHistoryIdx = 1;
    pushOrReplaceHistory('replace', rt.currentHistoryIdx, window.location.href, window.location.href);
  }
}

export function initInstantRouter(): void {
  const win = window as InstantRouterWindow;
  if (win.__instantRouterBooted) return;
  win.__instantRouterBooted = true;

  if ('scrollRestoration' in history) {
    history.scrollRestoration = 'manual';
  }

  const assets = createAssetManager();
  const cache = createPageCacheStore((styles) => assets.schedulePrewarmInlineStyles(styles));
  const rt: RouterRuntime = {
    assets,
    cache,
    prefetcher: createPrefetcher(cache),
    loadingBar: createLoadingBarController(),
    pageScripts: createPageScriptRunner(),
    currentNavId: 0,
    currentHistoryIdx: 0,
    nextHistoryIdx: 1,
    currentPageKey: '',
    currentPageUrl: '',
  };

  bindNavigationEvents(rt);
  bootInitialPage(rt);
  rt.prefetcher.scheduleIdlePrefetch();

  win.__instantRouter = {
    navigate: (url, opts) => navigateRuntime(rt, url, opts),
    prefetch: (url, priority) => rt.prefetcher.prefetchUrl(url, priority),
    getCacheSize: () => rt.cache.size(),
  };
}
