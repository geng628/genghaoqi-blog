/**
 * 全站共享基础工具函数（单一真源：HTML 转义、低带宽探测、减弱动效偏好与空闲调度）
 */

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isLowBandwidth(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  const conn = nav.connection;
  if (!conn) return false;
  return Boolean(
    conn.saveData || conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g'
  );
}

let cachedReducedMotionMq: MediaQueryList | null = null;

export function getReducedMotionMediaQuery(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return null;
  }
  if (!cachedReducedMotionMq) {
    cachedReducedMotionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  }
  return cachedReducedMotionMq;
}

export function prefersReducedMotion(): boolean {
  return Boolean(getReducedMotionMediaQuery()?.matches);
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.isContentEditable
  );
}

export function scheduleIdle(fn: () => void, timeoutMs = 1500, fallbackDelayMs = 500): void {
  if (typeof window === 'undefined') return;
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(fn, { timeout: timeoutMs });
  } else {
    window.setTimeout(fn, fallbackDelayMs);
  }
}
