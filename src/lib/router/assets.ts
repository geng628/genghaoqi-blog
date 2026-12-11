/**
 * 页面静态资产去重与按需加载器（样式表、内联去重 <style>、外链与内联 ES module）
 */
import { scheduleIdle } from '../dom-utils.ts';
import { hashCss } from './config.ts';
import type { InlineModuleEntry, InlineStyleEntry } from './types.ts';

export interface AssetManager {
  recordInitialAssets: () => void;
  ensureInlineStyles: (entries: InlineStyleEntry[]) => void;
  schedulePrewarmInlineStyles: (entries: InlineStyleEntry[]) => void;
  hasMissingStylesheets: (urls: string[]) => boolean;
  ensureStylesheets: (urls: string[]) => Promise<void>;
  hasMissingModules: (urls: string[]) => boolean;
  ensureModuleScripts: (urls: string[]) => Promise<void>;
  ensureInlineModuleScripts: (entries: InlineModuleEntry[]) => void;
}

export function createAssetManager(): AssetManager {
  const loadedModules = new Set<string>();
  const loadedInlineModules = new Set<string>();
  const loadedStylesheets = new Set<string>();
  const loadedInlineStyles = new Set<string>();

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
    scheduleIdle(() => ensureInlineStyles(missing), 600, 60);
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
    if (!liveMain) return;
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

  function ensureInlineModuleScripts(entries: InlineModuleEntry[]): void {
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

  return {
    recordInitialAssets,
    ensureInlineStyles,
    schedulePrewarmInlineStyles,
    hasMissingStylesheets: (urls) => urls.some((href) => !loadedStylesheets.has(href)),
    ensureStylesheets,
    hasMissingModules: (urls) => urls.some((src) => !loadedModules.has(src)),
    ensureModuleScripts,
    ensureInlineModuleScripts,
  };
}
