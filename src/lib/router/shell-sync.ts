/**
 * 文档元数据、布局壳层属性同步、锚点滚动与冷门路由加载微光条
 * （不再跨边界操作顶栏与 #back-to-top，两者各自通过事件订阅自治）
 */
import { prefersReducedMotion } from '../dom-utils.ts';
import type { CachedPage } from './types.ts';

export function syncHeadMetadata(page: CachedPage): void {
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

export function syncShellAttributes(page: CachedPage): void {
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
}

export function scrollToHashTarget(hash: string, smooth: boolean): boolean {
  if (!hash || hash === '#') return false;
  let id = hash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {}
  const target = document.getElementById(id);
  if (!target) return false;
  target.scrollIntoView({
    behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto',
    block: 'start',
  });
  return true;
}

export function createLoadingBarController() {
  let showTimer = 0;
  let hideTimer = 0;

  function start(): void {
    const bar = document.getElementById('route-loading-bar');
    if (!bar) return;
    window.clearTimeout(showTimer);
    window.clearTimeout(hideTimer);
    showTimer = window.setTimeout(() => {
      bar.dataset.state = 'loading';
    }, 80);
  }

  function finish(): void {
    const bar = document.getElementById('route-loading-bar');
    window.clearTimeout(showTimer);
    window.clearTimeout(hideTimer);
    if (!bar) return;

    if (bar.dataset.state === 'loading') {
      bar.dataset.state = 'finishing';
      hideTimer = window.setTimeout(() => {
        bar.dataset.state = 'idle';
      }, 220);
    } else {
      bar.dataset.state = 'idle';
    }
  }

  return { start, finish };
}
