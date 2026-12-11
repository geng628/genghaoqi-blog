/**
 * 互动文章经典内联脚本的页面级安全作用域与自动卸载注册表
 */
import type { PageScriptScope } from './types.ts';

interface TrackedListener {
  target: EventTarget;
  type: string;
  wrapped: EventListener;
  original: EventListenerOrEventListenerObject;
  capture: boolean;
}

function getCaptureFlag(options?: boolean | AddEventListenerOptions): boolean {
  return typeof options === 'boolean' ? options : Boolean(options?.capture);
}

function bindNativeMember(host: object, prop: PropertyKey): unknown {
  const val = Reflect.get(host, prop, host);
  return typeof val === 'function' && !('prototype' in val) ? val.bind(host) : val;
}

function createListenerRegistry(isDisposed: () => boolean) {
  const listeners: TrackedListener[] = [];

  function add(
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions
  ): void {
    if (isDisposed() || !listener) return;
    const capture = getCaptureFlag(options);
    const wrapped: EventListener = (event) => {
      if (isDisposed()) return;
      if (typeof listener === 'function') listener.call(target, event);
      else if (typeof listener.handleEvent === 'function') listener.handleEvent(event);
    };
    target.addEventListener(type, wrapped, options);
    listeners.push({ target, type, wrapped, original: listener, capture });
  }

  function remove(
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions
  ): void {
    if (!listener) return;
    const capture = getCaptureFlag(options);
    for (let i = listeners.length - 1; i >= 0; i -= 1) {
      const entry = listeners[i];
      if (
        entry.target === target &&
        entry.type === type &&
        entry.original === listener &&
        entry.capture === capture
      ) {
        target.removeEventListener(type, entry.wrapped, options);
        listeners.splice(i, 1);
        return;
      }
    }
    target.removeEventListener(type, listener, options);
  }

  function clearAll(): void {
    for (const entry of listeners) {
      entry.target.removeEventListener(entry.type, entry.wrapped, entry.capture);
    }
    listeners.length = 0;
  }

  return { add, remove, clearAll };
}

function createTimerRegistry(isDisposed: () => boolean) {
  const intervals = new Set<number>();
  const timeouts = new Set<number>();
  const rafs = new Set<number>();

  function runTimerHandler(handler: TimerHandler, args: unknown[]): void {
    if (typeof handler === 'function') handler(...args);
    else if (typeof handler === 'string') (new Function(handler) as () => void)();
  }

  function setIntervalScoped(handler: TimerHandler, timeout?: number, ...args: unknown[]): number {
    if (isDisposed()) return 0;
    const id = window.setInterval(
      (...cbArgs: unknown[]) => {
        if (isDisposed()) {
          window.clearInterval(id);
          intervals.delete(id);
          return;
        }
        runTimerHandler(handler, cbArgs);
      },
      timeout,
      ...args
    );
    intervals.add(id);
    return id;
  }

  function clearIntervalScoped(id?: number): void {
    if (typeof id === 'number') {
      intervals.delete(id);
      window.clearInterval(id);
    }
  }

  function setTimeoutScoped(handler: TimerHandler, timeout?: number, ...args: unknown[]): number {
    if (isDisposed()) return 0;
    let id = 0;
    id = window.setTimeout(
      (...cbArgs: unknown[]) => {
        timeouts.delete(id);
        if (!isDisposed()) runTimerHandler(handler, cbArgs);
      },
      timeout,
      ...args
    );
    timeouts.add(id);
    return id;
  }

  function clearTimeoutScoped(id?: number): void {
    if (typeof id === 'number') {
      timeouts.delete(id);
      window.clearTimeout(id);
    }
  }

  function rafScoped(cb: FrameRequestCallback): number {
    if (isDisposed()) return 0;
    let id = 0;
    id = window.requestAnimationFrame((ts) => {
      rafs.delete(id);
      if (!isDisposed()) cb(ts);
    });
    rafs.add(id);
    return id;
  }

  function cancelRafScoped(id: number): void {
    rafs.delete(id);
    window.cancelAnimationFrame(id);
  }

  function clearAll(): void {
    for (const id of intervals) window.clearInterval(id);
    intervals.clear();
    for (const id of timeouts) window.clearTimeout(id);
    timeouts.clear();
    for (const id of rafs) window.cancelAnimationFrame(id);
    rafs.clear();
  }

  return {
    setIntervalScoped,
    clearIntervalScoped,
    setTimeoutScoped,
    clearTimeoutScoped,
    rafScoped,
    cancelRafScoped,
    clearAll,
  };
}

export function createPageScriptScope(): PageScriptScope {
  let disposed = false;
  const isDisposed = () => disposed;
  const listenerReg = createListenerRegistry(isDisposed);
  const timerReg = createTimerRegistry(isDisposed);

  const scopedDocument = new Proxy(Object.create(null) as Document, {
    get(_target, prop) {
      if (prop === 'addEventListener') {
        return (
          type: string,
          listener: EventListenerOrEventListenerObject | null,
          options?: boolean | AddEventListenerOptions
        ) => listenerReg.add(document, type, listener, options);
      }
      if (prop === 'removeEventListener') {
        return (
          type: string,
          listener: EventListenerOrEventListenerObject | null,
          options?: boolean | EventListenerOptions
        ) => listenerReg.remove(document, type, listener, options);
      }
      if (prop === 'defaultView') return scopedWindow;
      return bindNativeMember(document, prop);
    },
    set: (_target, prop, value) => Reflect.set(document, prop, value, document),
    has: (_target, prop) => Reflect.has(document, prop),
  });

  const scopedWindow = new Proxy(Object.create(null) as Window, {
    get(_target, prop) {
      if (prop === 'addEventListener') {
        return (
          type: string,
          listener: EventListenerOrEventListenerObject | null,
          options?: boolean | AddEventListenerOptions
        ) => listenerReg.add(window, type, listener, options);
      }
      if (prop === 'removeEventListener') {
        return (
          type: string,
          listener: EventListenerOrEventListenerObject | null,
          options?: boolean | EventListenerOptions
        ) => listenerReg.remove(window, type, listener, options);
      }
      if (prop === 'setInterval') return timerReg.setIntervalScoped;
      if (prop === 'clearInterval') return timerReg.clearIntervalScoped;
      if (prop === 'setTimeout') return timerReg.setTimeoutScoped;
      if (prop === 'clearTimeout') return timerReg.clearTimeoutScoped;
      if (prop === 'requestAnimationFrame') return timerReg.rafScoped;
      if (prop === 'cancelAnimationFrame') return timerReg.cancelRafScoped;
      if (prop === 'document') return scopedDocument;
      if (prop === 'window' || prop === 'self' || prop === 'globalThis') return scopedWindow;
      return bindNativeMember(window, prop);
    },
    set: (_target, prop, value) => Reflect.set(window, prop, value, window),
    has: (_target, prop) => Reflect.has(window, prop),
  });

  return {
    run(code: string): void {
      if (disposed || !code.trim()) return;
      const runner = new Function(
        'window',
        'document',
        'self',
        'globalThis',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        code
      );
      runner.call(
        scopedWindow,
        scopedWindow,
        scopedDocument,
        scopedWindow,
        scopedWindow,
        timerReg.setIntervalScoped,
        timerReg.clearIntervalScoped,
        timerReg.setTimeoutScoped,
        timerReg.clearTimeoutScoped,
        timerReg.rafScoped,
        timerReg.cancelRafScoped
      );
    },
    cleanup(): void {
      if (disposed) return;
      disposed = true;
      listenerReg.clearAll();
      timerReg.clearAll();
    },
  };
}

export interface PageScriptRunner {
  runNow: (sources: string[]) => void;
  scheduleDeferred: (sources: string[], isCurrentNav: () => boolean) => void;
  cleanup: () => void;
}

export function createPageScriptRunner(): PageScriptRunner {
  let activeScope: PageScriptScope | null = null;
  let raf1 = 0;
  let raf2 = 0;

  function cancelPending(): void {
    if (raf1) {
      cancelAnimationFrame(raf1);
      raf1 = 0;
    }
    if (raf2) {
      cancelAnimationFrame(raf2);
      raf2 = 0;
    }
  }

  function cleanup(): void {
    cancelPending();
    if (activeScope) {
      const scope = activeScope;
      activeScope = null;
      scope.cleanup();
    }
  }

  function runNow(sources: string[]): void {
    if (sources.length === 0) return;
    if (!activeScope) activeScope = createPageScriptScope();
    for (const code of sources) {
      try {
        activeScope.run(code);
      } catch (err) {
        console.error('[instant-router] page script error:', err);
      }
    }
  }

  function scheduleDeferred(sources: string[], isCurrentNav: () => boolean): void {
    cancelPending();
    if (sources.length === 0) return;
    raf1 = requestAnimationFrame(() => {
      raf1 = 0;
      raf2 = requestAnimationFrame(() => {
        raf2 = 0;
        if (isCurrentNav()) runNow(sources);
      });
    });
  }

  return { runNow, scheduleDeferred, cleanup };
}
