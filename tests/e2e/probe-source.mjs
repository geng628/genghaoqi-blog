/**
 * 注入至页面首字节执行前的浏览器遥测探针（Page.addScriptToEvaluateOnNewDocument）
 *
 * 采集：
 * - console.error 与未捕获 pageerror / unhandledrejection
 * - document.startViewTransition 调用次数
 * - window.fetch 请求日志
 * - history.replaceState 调用次数
 * - PerformanceObserver longtask 记录
 */

export const PROBE_SOURCE = `
(() => {
  if (window.__regProbeInstalled) return;
  window.__regProbeInstalled = true;

  const probe = {
    consoleErrors: [],
    pageErrors: [],
    startViewTransitionCalls: 0,
    fetchLog: [],
    replaceStateCount: 0,
    longTasks: [],
  };
  window.__regProbe = probe;

  const origConsoleError = console.error.bind(console);
  console.error = (...args) => {
    probe.consoleErrors.push(
      args.map((a) => (typeof a === 'string' ? a : (a && a.stack) || String(a))).join(' ')
    );
    return origConsoleError(...args);
  };

  window.addEventListener('error', (ev) => {
    probe.pageErrors.push(ev.message || String(ev.error || 'unknown error'));
  });

  window.addEventListener('unhandledrejection', (ev) => {
    const r = ev.reason;
    probe.pageErrors.push('unhandledrejection: ' + ((r && r.stack) || String(r)));
  });

  if (
    typeof Document !== 'undefined' &&
    Document.prototype &&
    'startViewTransition' in Document.prototype
  ) {
    const origSVT = Document.prototype.startViewTransition;
    Document.prototype.startViewTransition = function (...args) {
      probe.startViewTransitionCalls += 1;
      return origSVT.apply(this, args);
    };
  }

  if (typeof window.fetch === 'function') {
    const origFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      try {
        const rawUrl = typeof input === 'string' ? input : (input && input.url) || String(input);
        const resolved = new URL(rawUrl, window.location.href);
        probe.fetchLog.push({
          href: resolved.href,
          pathname: resolved.pathname,
          ts: performance.now(),
        });
      } catch {}
      return origFetch(input, init);
    };
  }

  if (
    typeof History !== 'undefined' &&
    History.prototype &&
    typeof History.prototype.replaceState === 'function'
  ) {
    const origReplaceState = History.prototype.replaceState;
    History.prototype.replaceState = function (...args) {
      probe.replaceStateCount += 1;
      return origReplaceState.apply(this, args);
    };
  }

  try {
    if (typeof PerformanceObserver === 'function') {
      const po = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          probe.longTasks.push({
            startTime: entry.startTime,
            duration: entry.duration,
          });
        }
      });
      po.observe({ type: 'longtask', buffered: true });
    }
  } catch {}
})();
`;
