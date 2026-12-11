/**
 * 固定顶栏独立控制器（收回原耦合在 instant-router 中的顶栏职责）
 *
 * 职责：
 * 1. 预测量导航链接几何坐标（0 FSL），用纯 GPU translate3d + scaleX 驱动朱砂红滑动指示条；
 * 2. 监听 #header-scroll-sentinel 的 IntersectionObserver，下沉 data-header-scrolled 至 #site-header；
 * 3. 订阅 router:will-navigate / router:scrolled / astro:after-swap 事件，与路由器完全松耦合。
 */
import { prefersReducedMotion } from './dom-utils.ts';

interface NavMetric {
  link: HTMLAnchorElement;
  href: string;
  matches: string[];
  x: number;
  w: number;
}

interface HeaderControllerWindow extends Window {
  __headerControllerBooted?: boolean;
}

function doesMetricMatch(metric: NavMetric, pathname: string): boolean {
  if (metric.href === '/') return pathname === '/';
  return metric.matches.some((prefix) => pathname.startsWith(prefix));
}

export function initHeaderController(): void {
  const win = window as HeaderControllerWindow;
  if (win.__headerControllerBooted) return;
  win.__headerControllerBooted = true;

  let navMetrics: NavMetric[] = [];
  let siteHeaderEl: HTMLElement | null = document.getElementById('site-header');
  let navResizeTimer = 0;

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
    if (!animate || prefersReducedMotion()) {
      indicator.style.transition = 'none';
      indicator.style.transform = targetTransform;
      indicator.style.opacity = '1';
      // 仅在无动画校准（首屏 / resize / 字体加载）时同步提交帧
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

  document.addEventListener('router:will-navigate', (event) => {
    const detail = (event as CustomEvent<{ pathname?: string; animate?: boolean }>).detail;
    if (detail?.pathname) {
      syncNavIndicator(detail.pathname, detail.animate !== false);
    }
  });

  document.addEventListener('router:scrolled', (event) => {
    const detail = (event as CustomEvent<{ scrolled?: boolean }>).detail;
    if (typeof detail?.scrolled === 'boolean') {
      syncHeaderScrolled(detail.scrolled);
    }
  });

  document.addEventListener('astro:after-swap', () => {
    syncNavIndicator(window.location.pathname, true);
  });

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

  initHeaderScrollObserver();
  syncNavIndicator(window.location.pathname, false, true);
}
