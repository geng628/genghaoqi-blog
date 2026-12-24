/**
 * 壳层导航、首屏字重、藏书票插页与跨页动态视频回归套件（断言 2、3、4、9）
 */

export async function runShellAndNavSuite(page, record) {
  const initSnap = await page.evaluate(() => {
    const header = document.getElementById('site-header');
    const backdrop = document.getElementById('rem-fullscreen-backdrop');
    const paperSheet = document.querySelector('.paper-sheet');
    const main = document.querySelector('main.paper-main');
    const footer = document.querySelector('footer');
    const searchModal = document.getElementById('search-modal');
    const activeVideo = document.querySelector(
      '#rem-fullscreen-backdrop .backdrop-scene.is-active video[data-fs-video]'
    );
    const homeLink = document.querySelector('#site-nav a[data-nav-href="/"]');
    const postsLink = document.querySelector('#site-nav a[data-nav-href="/posts/"]');
    const canvas = document.getElementById('rem-particle-canvas');

    window.__shellRefs = {
      header,
      backdrop,
      paperSheet,
      main,
      footer,
      searchModal,
      activeVideo,
    };

    window.__regProbe.fetchLog.length = 0;
    window.__regProbe.longTasks.length = 0;
    window.__regProbe.startViewTransitionCalls = 0;

    return {
      pathname: location.pathname,
      headerTop: header ? header.getBoundingClientRect().top : null,
      paperSheetTop: paperSheet ? paperSheet.getBoundingClientRect().top : null,
      homeWeightBefore: homeLink ? getComputedStyle(homeLink).fontWeight : null,
      postsWeightBefore: postsLink ? getComputedStyle(postsLink).fontWeight : null,
      videoTimeBefore: activeVideo ? activeVideo.currentTime : null,
      videoPausedBefore: activeVideo ? activeVideo.paused : null,
      liveActive: document.documentElement.dataset.remLiveActive,
      canvasSize: canvas ? { width: canvas.width, height: canvas.height } : null,
    };
  });

  // 顶栏 5 入口实点互切：/ -> /posts/ -> /series/ -> /works/ -> /tags/ -> /
  const navTargets = ['/posts/', '/series/', '/works/', '/tags/', '/'];
  const navStepSnapshots = [];

  for (const href of navTargets) {
    await page.click(`#site-nav a[data-nav-href="${href}"]`, {
      label: `navigate to ${href}`,
    });
    await page.waitForFunction(
      (expected) => location.pathname === expected,
      href,
      { timeout: 5000 }
    );
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    );

    const snap = await page.evaluate((targetHref) => {
      const refs = window.__shellRefs;
      const header = document.getElementById('site-header');
      const backdrop = document.getElementById('rem-fullscreen-backdrop');
      const paperSheet = document.querySelector('.paper-sheet');
      const main = document.querySelector('main.paper-main');
      const footer = document.querySelector('footer');
      const searchModal = document.getElementById('search-modal');
      const activeVideo = document.querySelector(
        '#rem-fullscreen-backdrop .backdrop-scene.is-active video[data-fs-video]'
      );
      const homeLink = document.querySelector('#site-nav a[data-nav-href="/"]');
      const postsLink = document.querySelector('#site-nav a[data-nav-href="/posts/"]');
      const canvas = document.getElementById('rem-particle-canvas');

      return {
        targetHref,
        pathname: location.pathname,
        shellIntact:
          header === refs.header &&
          backdrop === refs.backdrop &&
          paperSheet === refs.paperSheet &&
          main === refs.main &&
          footer === refs.footer &&
          searchModal === refs.searchModal,
        sameVideoDom: Boolean(refs.activeVideo && activeVideo === refs.activeVideo),
        headerTop: header ? header.getBoundingClientRect().top : null,
        paperSheetTop: paperSheet ? paperSheet.getBoundingClientRect().top : null,
        homeWeight: homeLink ? getComputedStyle(homeLink).fontWeight : null,
        homeActive: homeLink ? homeLink.classList.contains('is-active') : null,
        postsWeight: postsLink ? getComputedStyle(postsLink).fontWeight : null,
        postsActive: postsLink ? postsLink.classList.contains('is-active') : null,
        videoTime: activeVideo ? activeVideo.currentTime : null,
        videoPaused: activeVideo ? activeVideo.paused : null,
        canvasSize: canvas ? { width: canvas.width, height: canvas.height } : null,
      };
    }, href);

    navStepSnapshots.push(snap);
  }

  await page.waitForTimeout(350);
  const navEndProbe = await page.evaluate(() => {
    const refs = window.__shellRefs;
    const activeVideo = document.querySelector(
      '#rem-fullscreen-backdrop .backdrop-scene.is-active video[data-fs-video]'
    );
    const canvas = document.getElementById('rem-particle-canvas');
    const navPathSet = new Set(['/', '/posts/', '/series/', '/works/', '/tags/']);
    const targetPageFetches = window.__regProbe.fetchLog.filter((item) =>
      navPathSet.has(item.pathname)
    );
    return {
      targetPageFetches,
      startViewTransitionCalls: window.__regProbe.startViewTransitionCalls,
      longTasks: window.__regProbe.longTasks.slice(),
      sameVideoDom: Boolean(refs.activeVideo && activeVideo === refs.activeVideo),
      videoTimeAfter: activeVideo ? activeVideo.currentTime : null,
      videoPausedAfter: activeVideo ? activeVideo.paused : null,
      canvasSize: canvas ? { width: canvas.width, height: canvas.height } : null,
    };
  });

  // 断言 2
  const allShellIntact = navStepSnapshots.every((s) => s.shellIntact);
  const headerZeroDrift = navStepSnapshots.every(
    (s) => Math.abs(s.headerTop) <= 0.5 && Math.abs(s.headerTop - initSnap.headerTop) <= 0.5
  );
  const paperZeroDrift = navStepSnapshots.every(
    (s) => Math.abs(s.paperSheetTop - initSnap.paperSheetTop) <= 0.5
  );
  record(
    2,
    '顶栏 5 入口互切 0 fetch / 0 startViewTransition / 0 Long Task / 壳层常驻 / 0→0px 零跳动',
    navEndProbe.targetPageFetches.length === 0 &&
      navEndProbe.startViewTransitionCalls === 0 &&
      navEndProbe.longTasks.length === 0 &&
      allShellIntact &&
      headerZeroDrift &&
      paperZeroDrift,
    {
      targetPageFetches: navEndProbe.targetPageFetches.length,
      startViewTransitionCalls: navEndProbe.startViewTransitionCalls,
      longTasks: navEndProbe.longTasks.length,
      allShellIntact,
      headerTops: [initSnap.headerTop, ...navStepSnapshots.map((s) => s.headerTop)],
      paperSheetTops: [initSnap.paperSheetTop, ...navStepSnapshots.map((s) => s.paperSheetTop)],
    }
  );

  // 断言 3
  const firstPostsSnap = navStepSnapshots[0];
  record(
    3,
    '首屏导航切走不再残留加粗（/ -> /posts/ 后首页 400、笔记 600）',
    initSnap.homeWeightBefore === '600' &&
      firstPostsSnap.homeWeight === '400' &&
      firstPostsSnap.homeActive === false &&
      firstPostsSnap.postsWeight === '600' &&
      firstPostsSnap.postsActive === true,
    {
      before: { home: initSnap.homeWeightBefore, posts: initSnap.postsWeightBefore },
      after: {
        home: firstPostsSnap.homeWeight,
        homeActive: firstPostsSnap.homeActive,
        posts: firstPostsSnap.postsWeight,
        postsActive: firstPostsSnap.postsActive,
      },
    }
  );

  // 断言 9
  const videoAllSameDom = navStepSnapshots.every((s) => s.sameVideoDom) && navEndProbe.sameVideoDom;
  const videoAdvancing =
    typeof initSnap.videoTimeBefore === 'number' &&
    typeof navEndProbe.videoTimeAfter === 'number' &&
    navEndProbe.videoPausedAfter === false &&
    navEndProbe.videoTimeAfter > initSnap.videoTimeBefore;
  const canvasZero =
    navEndProbe.canvasSize !== null &&
    navEndProbe.canvasSize.width === 0 &&
    navEndProbe.canvasSize.height === 0;
  record(
    9,
    '动态视频跨页 sameVideoDom===true 且 currentTime 持续递增、闲置 Canvas 为 0x0',
    videoAllSameDom && videoAdvancing && canvasZero,
    {
      sameVideoDom: videoAllSameDom,
      videoTimeBefore: initSnap.videoTimeBefore,
      videoTimeAfter: navEndProbe.videoTimeAfter,
      videoPausedAfter: navEndProbe.videoPausedAfter,
      canvasSize: navEndProbe.canvasSize,
      liveActive: initSnap.liveActive,
    }
  );

  // 断言 4：内页回首页切「藏书票」插页正常渲染不空白
  await page.click('#site-nav a[data-nav-href="/posts/"]', { label: 'go to posts page' });
  await page.waitForFunction(() => location.pathname === '/posts/', undefined, { timeout: 5000 });
  await page.click('#site-nav a[data-nav-href="/"]', { label: 'return home from posts' });
  await page.waitForFunction(() => location.pathname === '/', undefined, { timeout: 5000 });

  await page.click('#rem-control-trigger', { label: 'open rem control popover' });
  await page.waitForSelector('#rem-control-popover:not([hidden])', { timeout: 3000 });
  await page.click('[data-rem-set-style="bookplate"]', { label: 'switch to bookplate style' });

  await page
    .waitForFunction(
      () => {
        const img = document.querySelector('[data-rem-plate-img]');
        return Boolean(
          document.documentElement.dataset.remStyle === 'bookplate' &&
            img &&
            img.getAttribute('src') &&
            img.complete &&
            img.naturalWidth > 0
        );
      },
      undefined,
      { timeout: 6000 }
    )
    .catch(() => {});

  const a4Snap = await page.evaluate(() => {
    const img = document.querySelector('[data-rem-plate-img]');
    return {
      style: document.documentElement.dataset.remStyle,
      exists: Boolean(img),
      src: img ? img.getAttribute('src') : null,
      complete: img ? img.complete : false,
      naturalWidth: img ? img.naturalWidth : 0,
      naturalHeight: img ? img.naturalHeight : 0,
    };
  });
  record(
    4,
    '内页回首页切「藏书票」插页正常渲染不空白（合法 src 且 complete && naturalWidth > 0）',
    a4Snap.style === 'bookplate' &&
      a4Snap.exists &&
      typeof a4Snap.src === 'string' &&
      a4Snap.src.startsWith('/images/bg/') &&
      a4Snap.complete === true &&
      a4Snap.naturalWidth > 0,
    a4Snap
  );

  // 恢复回开屏画境并关闭面板
  await page.click('[data-rem-set-style="frontispiece"]', { label: 'restore frontispiece style' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
}
