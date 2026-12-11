/**
 * 雷姆昼夜双画册与双栖背景系统主入口（薄编排层）
 */
import type { RemSceneId } from '../../config/theme-bg.ts';
import { getReducedMotionMediaQuery } from '../dom-utils.ts';
import { registerOverlay } from '../overlay-stack.ts';
import {
  clearHomePlateHandles,
  collectShellHandles,
  refreshHomePlateHandles,
  type BackdropDomHandles,
} from './handles.ts';
import { createParticleController } from './particles.ts';
import {
  SCENE_MAP,
  applyStorageSync,
  persistClarity,
  persistDensity,
  persistMotion,
  persistScene,
  persistStyle,
  persistThemeToggle,
  pickRandomOtherScene,
  readBackdropState,
} from './state.ts';
import { createBackdropSyncer, type BackdropSyncer } from './sync.ts';
import { createVideoController, type VideoController } from './video.ts';

interface RemRuntimeWindow extends Window {
  __remBackdropBooted?: boolean;
  __remSyncCount?: number;
}

function setPopoverOpen(handles: BackdropDomHandles, open: boolean): void {
  if (!handles.controlPopover || !handles.controlTrigger) return;
  handles.controlPopover.hidden = !open;
  handles.controlTrigger.setAttribute('aria-expanded', String(open));
}

function handleBackdropClick(
  e: MouseEvent,
  root: HTMLElement,
  handles: BackdropDomHandles,
  videoCtrl: VideoController,
  syncer: BackdropSyncer,
  setGallery: (next: 'on' | 'off') => void
): void {
  const target = e.target;
  if (!(target instanceof Element)) return;

  if (target.closest('#rem-control-trigger')) {
    e.stopPropagation();
    setPopoverOpen(handles, Boolean(handles.controlPopover?.hidden));
    return;
  }

  if (
    handles.controlPopover &&
    !handles.controlPopover.hidden &&
    handles.controlRoot &&
    !handles.controlRoot.contains(target)
  ) {
    setPopoverOpen(handles, false);
  }

  const styleBtn = target.closest<HTMLElement>('[data-rem-set-style]');
  if (styleBtn) {
    const val = styleBtn.dataset.remSetStyle;
    if (val === 'frontispiece' || val === 'bookplate') {
      persistStyle(root, val);
      if (val === 'bookplate' && root.dataset.pageType === 'home') {
        refreshHomePlateHandles(root, handles, videoCtrl);
      }
      syncer.syncAll();
    }
    return;
  }

  const sceneBtn = target.closest<HTMLElement>('[data-rem-set-scene]');
  if (sceneBtn) {
    const val = sceneBtn.dataset.remSetScene as RemSceneId | undefined;
    if (val && SCENE_MAP.has(val) && persistScene(root, val)) syncer.syncAll();
    return;
  }

  if (target.closest('[data-rem-shuffle-scene]')) {
    const pick = pickRandomOtherScene(root);
    if (pick && persistScene(root, pick)) syncer.syncAll();
    return;
  }

  const motionBtn = target.closest<HTMLElement>('[data-rem-set-motion]');
  if (motionBtn) {
    const val = motionBtn.dataset.remSetMotion;
    if (val === 'live' || val === 'still') {
      persistMotion(root, val);
      syncer.syncAll();
    }
    return;
  }

  const clarityBtn = target.closest<HTMLElement>('[data-rem-set-clarity]');
  if (clarityBtn) {
    const val = clarityBtn.dataset.remSetClarity;
    if (val === 'airy' || val === 'comfort') {
      persistClarity(root, val);
      syncer.syncAll();
    }
    return;
  }

  const densityBtn = target.closest<HTMLElement>('[data-rem-set-density]');
  if (densityBtn) {
    const val = densityBtn.dataset.remSetDensity;
    if (val === 'clear' || val === 'subtle') {
      persistDensity(root, val);
      syncer.syncAll();
    }
    return;
  }

  if (target.closest('[data-rem-toggle-density]')) {
    persistDensity(root, readBackdropState(root).density === 'clear' ? 'subtle' : 'clear');
    syncer.syncAll();
    return;
  }

  if (target.closest('[data-rem-open-gallery]')) {
    setGallery('on');
    return;
  }

  if (target.closest('[data-rem-close-gallery]') || target.closest('#rem-showcase-dismiss')) {
    setGallery('off');
    return;
  }

  if (target.closest('[data-rem-toggle-theme]')) {
    persistThemeToggle(root);
    syncer.syncAll();
  }
}

export function initRemBackdrop(): void {
  const win = window as RemRuntimeWindow;
  if (win.__remBackdropBooted) return;
  win.__remBackdropBooted = true;
  win.__remSyncCount = 0;

  const root = document.documentElement;
  let syncAllRef: (force?: boolean) => void = () => {};

  const videoCtrl = createVideoController(() => syncAllRef(true));
  const handles = collectShellHandles(root, videoCtrl);
  const particleCtrl = createParticleController(() => handles.canvas);
  const syncer = createBackdropSyncer(root, handles, videoCtrl, particleCtrl);
  syncAllRef = syncer.syncAll;

  function setGallery(next: 'on' | 'off'): void {
    if (next === 'on') setPopoverOpen(handles, false);
    root.dataset.remGallery = next;
    syncer.syncAll();
  }

  registerOverlay({
    id: 'rem-control-popover',
    priority: 65,
    isOpen: () => Boolean(handles.controlPopover && !handles.controlPopover.hidden),
    close: () => setPopoverOpen(handles, false),
    closeOnSearchOpen: true,
  });

  registerOverlay({
    id: 'rem-gallery',
    priority: 95,
    isOpen: () => readBackdropState(root).gallery === 'on',
    close: () => setGallery('off'),
    locksScroll: () => {
      const st = readBackdropState(root);
      return st.style === 'bookplate' && st.gallery === 'on';
    },
    closeOnSearchOpen: true,
  });

  document.addEventListener('click', (e) =>
    handleBackdropClick(e, root, handles, videoCtrl, syncer, setGallery)
  );

  document.addEventListener('astro:before-swap', () => {
    videoCtrl.markSwapResumeWindow(700);
  });

  document.addEventListener('astro:after-swap', () => {
    if (readBackdropState(root).style === 'bookplate' && root.dataset.pageType === 'home') {
      refreshHomePlateHandles(root, handles, videoCtrl);
      syncer.syncAll(true);
    } else {
      clearHomePlateHandles(handles);
    }
  });

  document.addEventListener('astro:page-load', () => {
    videoCtrl.resumeFullscreenVideos(handles.fsVideos);
    syncer.syncAll(false);
  });

  let resizeTimer: number | undefined;
  window.addEventListener(
    'resize',
    () => {
      particleCtrl.handleResize();
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => syncer.syncAll(), 140);
    },
    { passive: true }
  );

  document.addEventListener('visibilitychange', () => syncer.syncAll());

  const reducedMotionMq = getReducedMotionMediaQuery();
  if (reducedMotionMq && typeof reducedMotionMq.addEventListener === 'function') {
    reducedMotionMq.addEventListener('change', () => syncer.syncAll());
  }

  window.addEventListener('storage', (e) => {
    if (applyStorageSync(root, e)) syncer.syncAll();
  });

  syncer.observeRoot();
  syncer.syncAll(true);
}
