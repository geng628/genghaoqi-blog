/**
 * 全站统一弹窗/浮层栈管理器（单一真源）
 *
 * 职责：
 * 1. 按 priority（与 tokens.css --z-* 层次一致）统一调度 Esc，每次仅关闭最顶层打开弹窗；
 * 2. 提供 Cmd+K / 打开搜索前的互斥清理能力，彻底杜绝弹窗层级倒置与跨模块私有 DOM 耦合；
 * 3. 基于打开状态的派生引用计数管理 document.body.style.overflow，避免多弹窗互相覆盖滚动锁；
 * 4. 在 astro:before-swap 时自动收拢所有已打开浮层并释放滚动锁。
 */

export interface OverlayEntry {
  id: string;
  /** 层次优先级（与 tokens.css --z-* 对齐：popover=65, lightbox=90, gallery=95, search=100） */
  priority: number;
  isOpen: () => boolean;
  close: () => void;
  /** 打开时是否锁定 body 滚动（支持按态动态判定，如画境赏图不锁、藏书票灯箱锁） */
  locksScroll?: boolean | (() => boolean);
  /** 打开全局搜索框前是否应自动关闭此浮层 */
  closeOnSearchOpen?: boolean;
}

interface OverlayStackState {
  bound: boolean;
  entries: Map<string, OverlayEntry>;
}

const OVERLAY_STACK_KEY = '__blogOverlayStackState';

function getStackState(): OverlayStackState {
  const win = window as unknown as Record<string, OverlayStackState | undefined>;
  if (!win[OVERLAY_STACK_KEY]) {
    win[OVERLAY_STACK_KEY] = {
      bound: false,
      entries: new Map(),
    };
  }
  return win[OVERLAY_STACK_KEY];
}

function shouldEntryLockScroll(entry: OverlayEntry): boolean {
  if (!entry.isOpen()) return false;
  if (typeof entry.locksScroll === 'function') return entry.locksScroll();
  return Boolean(entry.locksScroll);
}

export function syncBodyScrollLock(): void {
  if (typeof document === 'undefined' || !document.body) return;
  const state = getStackState();
  let lockCount = 0;
  for (const entry of state.entries.values()) {
    if (shouldEntryLockScroll(entry)) {
      lockCount += 1;
    }
  }
  const nextOverflow = lockCount > 0 ? 'hidden' : '';
  if (document.body.style.overflow !== nextOverflow) {
    document.body.style.overflow = nextOverflow;
  }
}

export function closeTopmostOverlay(): boolean {
  const state = getStackState();
  let topmost: OverlayEntry | null = null;
  for (const entry of state.entries.values()) {
    if (!entry.isOpen()) continue;
    if (!topmost || entry.priority > topmost.priority) {
      topmost = entry;
    }
  }
  if (!topmost) return false;
  topmost.close();
  syncBodyScrollLock();
  return true;
}

export function closeOverlaysBeforeSearch(): void {
  const state = getStackState();
  for (const entry of state.entries.values()) {
    if (entry.closeOnSearchOpen && entry.isOpen()) {
      entry.close();
    }
  }
  syncBodyScrollLock();
}

export function closeAllOverlays(): void {
  const state = getStackState();
  for (const entry of state.entries.values()) {
    if (entry.isOpen()) {
      entry.close();
    }
  }
  syncBodyScrollLock();
}

function bindOverlayStackOnce(): void {
  const state = getStackState();
  if (state.bound) return;
  state.bound = true;

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (closeTopmostOverlay()) {
      e.preventDefault();
    }
  });

  document.addEventListener('astro:before-swap', () => {
    closeAllOverlays();
  });
}

export function registerOverlay(entry: OverlayEntry): void {
  bindOverlayStackOnce();
  getStackState().entries.set(entry.id, entry);
  syncBodyScrollLock();
}
