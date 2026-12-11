/**
 * 分层预取队列与视口空闲预取调度器（并发 <= 2，交互意图高优直通）
 */
import { isLowBandwidth, scheduleIdle } from '../dom-utils.ts';
import type { PageCacheStore } from './cache.ts';
import {
  ARTICLE_PATH_RE,
  CACHE_TTL_MS,
  MAX_CONCURRENT_PREFETCH,
  PRIMARY_NAV_PATHS,
  VIEWPORT_PREFETCH_LIMIT,
  getCacheKey,
  normalizeInternalUrl,
} from './config.ts';

export interface Prefetcher {
  prefetchUrl: (raw: string | URL, priority?: 'high' | 'low') => void;
  scheduleViewportObserve: () => void;
  scheduleIdlePrefetch: () => void;
}

export function createPrefetcher(cache: PageCacheStore): Prefetcher {
  const lowPriorityQueue: string[] = [];
  const lowPriorityQueuedSet = new Set<string>();
  let activeLowPrefetches = 0;
  let viewportScheduleTimer = 0;
  let viewportObserver: IntersectionObserver | null = null;

  function drainLowPriorityQueue(): void {
    while (activeLowPrefetches < MAX_CONCURRENT_PREFETCH && lowPriorityQueue.length > 0) {
      const nextRaw = lowPriorityQueue.shift();
      if (!nextRaw) break;
      lowPriorityQueuedSet.delete(nextRaw);

      const url = normalizeInternalUrl(nextRaw);
      if (!url) continue;
      const key = getCacheKey(url);
      if (cache.has(key) || cache.hasInFlight(key)) continue;

      activeLowPrefetches += 1;
      void cache.fetchPage(url, { prewarmStyles: true }).finally(() => {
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

    const existing = cache.peek(key);
    if (existing && Date.now() - existing.fetchedAt <= CACHE_TTL_MS) return;
    if (cache.hasInFlight(key)) return;

    if (priority === 'high') {
      void cache.fetchPage(url, { prewarmStyles: true });
      return;
    }

    if (isLowBandwidth() || lowPriorityQueuedSet.has(key)) return;
    lowPriorityQueuedSet.add(key);
    lowPriorityQueue.push(key);
    drainLowPriorityQueue();
  }

  function observeViewportLinks(): void {
    if (viewportObserver) {
      viewportObserver.disconnect();
      viewportObserver = null;
    }
    if (isLowBandwidth() || !('IntersectionObserver' in window)) return;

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
      if (seenKeys.has(key) || cache.has(key)) continue;
      seenKeys.add(key);

      if (ARTICLE_PATH_RE.test(url.pathname)) {
        articleCandidates.push(anchor);
      } else if (!url.pathname.startsWith('/tags/')) {
        fallbackCandidates.push(anchor);
      }
    }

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
    if (isLowBandwidth()) return;

    viewportScheduleTimer = window.setTimeout(() => {
      scheduleIdle(() => observeViewportLinks(), 600, 0);
    }, 120);
  }

  function scheduleIdlePrefetch(): void {
    if (isLowBandwidth()) return;
    const run = () => {
      for (const path of PRIMARY_NAV_PATHS) {
        prefetchUrl(path, 'low');
      }
      observeViewportLinks();
    };
    const trigger = () => scheduleIdle(run, 2200, 500);
    if (document.readyState === 'complete') {
      trigger();
    } else {
      window.addEventListener('load', trigger, { once: true });
    }
  }

  return { prefetchUrl, scheduleViewportObserve, scheduleIdlePrefetch };
}
