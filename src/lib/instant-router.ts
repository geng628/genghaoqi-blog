/**
 * 轻量入口 re-export（实际实现已按职责拆分至 src/lib/router/）
 */
export { initInstantRouter } from './router/index.ts';
export type { InstantRouterApi, NavigateOptions } from './router/types.ts';
