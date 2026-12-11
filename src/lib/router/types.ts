/**
 * 0ms 内存级局部静态路由器类型定义
 */

export interface InlineStyleEntry {
  hash: string;
  css: string;
}

export interface InlineModuleEntry {
  code: string;
  compiled: (() => void) | null;
}

export interface CachedPage {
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
  inlineModuleScripts: InlineModuleEntry[];
  stylesheets: string[];
  fetchedAt: number;
}

export interface InstantHistoryState {
  __instantRouter?: boolean;
  idx?: number;
  url?: string;
}

export interface NavigateOptions {
  replace?: boolean;
  isPopState?: boolean;
  savedScrollY?: number;
  hasSavedScroll?: boolean;
}

export interface PageScriptScope {
  run: (code: string) => void;
  cleanup: () => void;
}

export interface InstantRouterApi {
  navigate: (url: string, options?: { replace?: boolean }) => Promise<void>;
  prefetch: (url: string, priority?: 'high' | 'low') => void;
  getCacheSize: () => number;
}

export interface InstantRouterWindow extends Window {
  __instantRouterBooted?: boolean;
  __instantRouter?: InstantRouterApi;
}
