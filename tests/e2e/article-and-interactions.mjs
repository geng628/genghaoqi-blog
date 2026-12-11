/**
 * 文章页交互、脚本卸载防泄漏、同页 #hash、灯箱与搜索弹窗层级及滚动回归套件（断言 5、6、7、8）
 */

const REDIS_PATH = '/posts/myredis-day1-main-and-buffers/';
const IMAGE_ARTICLE_PATH = '/rcore/chapter-3/';

export async function runArticleAndInteractionsSuite(page, record) {
  // =========================================================================
  // 断言 5：离开《手写 Redis Day 1》后按 ArrowLeft/ArrowRight 0 pageerror、0 报错
  // =========================================================================
  await page.evaluate((url) => window.__instantRouter.navigate(url), REDIS_PATH);
  await page.waitForFunction((p) => location.pathname === p, REDIS_PATH, { timeout: 8000 });
  await page.waitForTimeout(350);

  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(100);

  const errorsBeforeLeaveRedis = await page.evaluate(() => ({
    pageErrors: window.__regProbe.pageErrors.length,
    consoleErrors: window.__regProbe.consoleErrors.length,
  }));

  await page.click('#site-nav a[data-nav-href="/posts/"]', { label: 'leave redis to posts' });
  await page.waitForFunction(() => location.pathname === '/posts/', undefined, { timeout: 5000 });
  await page.waitForTimeout(150);

  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(250);

  await page.click('#site-nav a[data-nav-href="/tags/"]', { label: 'leave posts to tags' });
  await page.waitForFunction(() => location.pathname === '/tags/', undefined, { timeout: 5000 });
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(200);

  const a5Snap = await page.evaluate((before) => ({
    newPageErrors: window.__regProbe.pageErrors.slice(before.pageErrors),
    newConsoleErrors: window.__regProbe.consoleErrors.slice(before.consoleErrors),
    notesFilterListElCleared: window.__notesFilterListEl == null,
  }), errorsBeforeLeaveRedis);

  record(
    5,
    '离开《手写 Redis Day 1》后按 ArrowLeft/ArrowRight 0 pageerror、0 报错（监听与定时器已回收）',
    a5Snap.newPageErrors.length === 0 &&
      a5Snap.newConsoleErrors.length === 0 &&
      a5Snap.notesFilterListElCleared,
    a5Snap
  );

  // =========================================================================
  // 断言 6：同页 #hash 锚点点击与 history.back() 回退不重建 <main> DOM
  // =========================================================================
  await page.evaluate((url) => window.__instantRouter.navigate(url), IMAGE_ARTICLE_PATH);
  await page.waitForFunction((p) => location.pathname === p, IMAGE_ARTICLE_PATH, { timeout: 8000 });
  await page.waitForTimeout(200);

  const hashSetup = await page.evaluate(() => {
    const main = document.querySelector('main.paper-main');
    window.__hashTestMainFirstChild = main ? main.firstElementChild : null;
    window.__hashTestSwapCount = 0;
    window.__hashSwapListener = () => {
      window.__hashTestSwapCount += 1;
    };
    document.addEventListener('astro:after-swap', window.__hashSwapListener);

    const headings = Array.from(document.querySelectorAll('.prose h2[id], .prose h3[id]'));
    return {
      hasFirstChild: Boolean(window.__hashTestMainFirstChild),
      thirdHeadingId: headings[2]?.id || headings[0]?.id || '',
    };
  });

  await page.click('.prose a.heading-anchor >> nth=0', { label: 'click prose heading anchor' });
  await page.waitForTimeout(150);
  const hashAfterAnchorClick = await page.evaluate(() => ({
    hash: location.hash,
    sameMainChild:
      document.querySelector('main.paper-main')?.firstElementChild ===
      window.__hashTestMainFirstChild,
    swapCount: window.__hashTestSwapCount,
  }));

  await page.evaluate(
    (id) => window.__instantRouter.navigate(`${location.pathname}#${encodeURIComponent(id)}`),
    hashSetup.thirdHeadingId
  );
  await page.waitForTimeout(150);
  const hashAfterPush = await page.evaluate(() => location.hash);

  await page.evaluate(() => history.back());
  await page
    .waitForFunction((prevHash) => location.hash !== prevHash, hashAfterPush, { timeout: 4000 })
    .catch(() => {});
  await page.waitForTimeout(200);

  const a6Snap = await page.evaluate(() => {
    document.removeEventListener('astro:after-swap', window.__hashSwapListener);
    return {
      hashAfterBack: location.hash,
      sameMainChildAfterBack:
        document.querySelector('main.paper-main')?.firstElementChild ===
        window.__hashTestMainFirstChild,
      swapCount: window.__hashTestSwapCount,
    };
  });

  record(
    6,
    '同页 #hash 锚点点击与 history.back() 回退不重建 <main> DOM（子节点引用严格 ===）',
    hashSetup.hasFirstChild &&
      Boolean(hashAfterAnchorClick.hash) &&
      hashAfterAnchorClick.sameMainChild &&
      Boolean(hashAfterPush) &&
      a6Snap.hashAfterBack !== hashAfterPush &&
      a6Snap.sameMainChildAfterBack &&
      a6Snap.swapCount === 0,
    { afterAnchorClick: hashAfterAnchorClick, hashAfterPush, afterBack: a6Snap }
  );

  // =========================================================================
  // 断言 7：打开正文大图灯箱后按 Cmd+K 不出现层级倒置与 Esc 错乱
  // =========================================================================
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.click('.prose img', { label: 'open prose image lightbox' });
  await page.waitForFunction(
    () => Boolean(document.getElementById('image-lightbox')?.classList.contains('open')),
    undefined,
    { timeout: 3000 }
  );

  const lightboxOpened = await page.evaluate(() => {
    const lb = document.getElementById('image-lightbox');
    const sm = document.getElementById('search-modal');
    return {
      open: Boolean(lb?.classList.contains('open')),
      zLightbox: lb ? Number.parseInt(getComputedStyle(lb).zIndex, 10) : NaN,
      zSearch: sm ? Number.parseInt(getComputedStyle(sm).zIndex, 10) : NaN,
    };
  });

  await page.keyboard.press('ControlOrMeta+k');
  await page.waitForFunction(
    () => document.getElementById('search-modal')?.dataset.open === 'true',
    undefined,
    { timeout: 3000 }
  );
  const afterCmdK = await page.evaluate(() => ({
    searchOpen: document.getElementById('search-modal')?.dataset.open === 'true',
    lightboxOpen: Boolean(document.getElementById('image-lightbox')?.classList.contains('open')),
  }));

  await page.keyboard.press('Escape');
  await page.waitForFunction(
    () => document.getElementById('search-modal')?.dataset.open === 'false',
    undefined,
    { timeout: 3000 }
  );
  const afterEscSearch = await page.evaluate(() => ({
    searchOpen: document.getElementById('search-modal')?.dataset.open === 'true',
    lightboxOpen: Boolean(document.getElementById('image-lightbox')?.classList.contains('open')),
  }));

  await page.click('.prose img', { label: 'reopen lightbox for Esc check' });
  await page.waitForFunction(
    () => Boolean(document.getElementById('image-lightbox')?.classList.contains('open')),
    undefined,
    { timeout: 3000 }
  );
  await page.keyboard.press('Escape');
  await page.waitForFunction(
    () => !document.getElementById('image-lightbox')?.classList.contains('open'),
    undefined,
    { timeout: 3000 }
  );
  const afterEscLightbox = await page.evaluate(() => ({
    lightboxOpen: Boolean(document.getElementById('image-lightbox')?.classList.contains('open')),
  }));

  record(
    7,
    '打开正文大图灯箱后按 Cmd+K 无层级倒置与 Esc 错乱',
    lightboxOpened.open &&
      lightboxOpened.zSearch > lightboxOpened.zLightbox &&
      afterCmdK.searchOpen &&
      !afterCmdK.lightboxOpen &&
      !afterEscSearch.searchOpen &&
      !afterEscSearch.lightboxOpen &&
      !afterEscLightbox.lightboxOpen,
    { lightboxOpened, afterCmdK, afterEscSearch, afterEscLightbox }
  );

  // =========================================================================
  // 断言 8：文章页滚动状态、TOC 吸顶 80px、#back-to-top 显隐与后退恢复、滚动期间 replaceState=0
  // =========================================================================
  await page.evaluate((url) => window.__instantRouter.navigate(url), REDIS_PATH);
  await page.waitForFunction((p) => location.pathname === p, REDIS_PATH, { timeout: 8000 });
  await page.waitForTimeout(250);

  await page.evaluate(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    window.__regProbe.replaceStateCount = 0;
  });
  await page.waitForTimeout(100);

  for (const y of [220, 480, 760, 1020]) {
    await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(200);

  const scrollArticleSnap = await page.evaluate(() => {
    const header = document.getElementById('site-header');
    const tocNav = document.getElementById('toc-nav');
    const tocSticky = tocNav ? tocNav.closest('.sticky') : null;
    const backBtn = document.getElementById('back-to-top');
    const backStyle = backBtn ? getComputedStyle(backBtn) : null;
    return {
      scrollY: window.scrollY,
      replaceStateDuringScroll: window.__regProbe.replaceStateCount,
      headerScrolled: header?.dataset.headerScrolled ?? null,
      htmlHasHeaderScrolled: document.documentElement.hasAttribute('data-header-scrolled'),
      tocStickyTop: tocSticky ? tocSticky.getBoundingClientRect().top : null,
      backEnabled: backBtn?.dataset.enabled ?? null,
      backVisible: backBtn?.dataset.visible ?? null,
      backOpacity: backStyle ? Number.parseFloat(backStyle.opacity) : 0,
      backPointerEvents: backStyle ? backStyle.pointerEvents : null,
    };
  });

  await page.click('#site-nav a[data-nav-href="/posts/"]', { label: 'go to non-article posts page' });
  await page.waitForFunction(() => location.pathname === '/posts/', undefined, { timeout: 5000 });
  await page.evaluate(() => window.scrollTo({ top: 750, behavior: 'instant' }));
  await page.waitForTimeout(200);

  const nonArticleBackSnap = await page.evaluate(() => {
    const backBtn = document.getElementById('back-to-top');
    const backStyle = backBtn ? getComputedStyle(backBtn) : null;
    return {
      pathname: location.pathname,
      scrollY: window.scrollY,
      backEnabled: backBtn?.dataset.enabled ?? null,
      backOpacity: backStyle ? Number.parseFloat(backStyle.opacity) : null,
      backPointerEvents: backStyle ? backStyle.pointerEvents : null,
    };
  });

  await page.evaluate(() => history.back());
  await page.waitForFunction((p) => location.pathname === p, REDIS_PATH, { timeout: 5000 });
  await page.waitForTimeout(200);

  const restoredScrollY = await page.evaluate(() => window.scrollY);

  await page.click('#back-to-top', { label: 'click back to top button' });
  await page.waitForFunction(() => window.scrollY <= 5, undefined, { timeout: 4000 }).catch(() => {});
  const afterBackToTopY = await page.evaluate(() => window.scrollY);

  record(
    8,
    '文章页滚动状态、TOC 吸顶 80px、#back-to-top 可用且非文章页不误显、后退恢复滚动且滚动期间 replaceState=0',
    scrollArticleSnap.scrollY >= 800 &&
      scrollArticleSnap.replaceStateDuringScroll === 0 &&
      scrollArticleSnap.headerScrolled === 'true' &&
      scrollArticleSnap.htmlHasHeaderScrolled === false &&
      typeof scrollArticleSnap.tocStickyTop === 'number' &&
      Math.abs(scrollArticleSnap.tocStickyTop - 80) <= 1.5 &&
      scrollArticleSnap.backEnabled === 'true' &&
      scrollArticleSnap.backVisible === 'true' &&
      scrollArticleSnap.backOpacity > 0.5 &&
      scrollArticleSnap.backPointerEvents !== 'none' &&
      nonArticleBackSnap.backEnabled === 'false' &&
      nonArticleBackSnap.backOpacity === 0 &&
      nonArticleBackSnap.backPointerEvents === 'none' &&
      Math.abs(restoredScrollY - scrollArticleSnap.scrollY) <= 12 &&
      afterBackToTopY <= 5,
    {
      articleScroll: scrollArticleSnap,
      nonArticleBack: nonArticleBackSnap,
      restoredScrollY,
      afterBackToTopY,
    }
  );
}
