/**
 * 背景双形态 DOM 状态同步引擎（快照去重 + takeRecords 杜绝 MutationObserver 双跑）
 */
import { REM_THEME } from '../../config/theme-bg.ts';
import { syncBodyScrollLock } from '../overlay-stack.ts';
import { refreshHomePlateHandles, type BackdropDomHandles } from './handles.ts';
import type { ParticleController } from './particles.ts';
import { readBackdropState, type BackdropState } from './state.ts';
import { ensureStaticImgLoaded, syncImgElement, type VideoController } from './video.ts';

interface RemSyncWindow extends Window {
  __remSyncCount?: number;
}

function setBtnState(btn: HTMLButtonElement, active: boolean): void {
  btn.classList.toggle('is-active', active);
  const val = String(active);
  if (btn.getAttribute('aria-pressed') !== val) btn.setAttribute('aria-pressed', val);
}

function syncRootAttributes(root: HTMLElement, st: BackdropState, liveNow: boolean): void {
  const bpScene = st.activeScene;
  if (root.dataset.remStyle !== st.style) root.dataset.remStyle = st.style;
  if (root.dataset.remDayScene !== st.dayScene) root.dataset.remDayScene = st.dayScene;
  if (root.dataset.remNightScene !== st.nightScene) root.dataset.remNightScene = st.nightScene;
  if (root.dataset.remActiveScene !== st.activeSceneId) {
    root.dataset.remActiveScene = st.activeSceneId;
  }
  if (root.dataset.remEffectiveScene !== st.effectiveSceneId) {
    root.dataset.remEffectiveScene = st.effectiveSceneId;
  }
  if (root.dataset.remMotion !== st.motion) root.dataset.remMotion = st.motion;
  if (root.dataset.remClarity !== st.clarity) root.dataset.remClarity = st.clarity;
  if (root.dataset.remDensity !== st.density) root.dataset.remDensity = st.density;
  if (root.dataset.remGallery !== st.gallery) root.dataset.remGallery = st.gallery;
  if (root.dataset.remBookplateRender !== bpScene.bookplateStyle) {
    root.dataset.remBookplateRender = bpScene.bookplateStyle;
  }
  const nextTone = bpScene.bookplateTone ?? 'default';
  if (root.dataset.remBookplateTone !== nextTone) {
    root.dataset.remBookplateTone = nextTone;
  }
  const nextLiveAttr = liveNow ? 'true' : 'false';
  if (root.dataset.remLiveActive !== nextLiveAttr) {
    root.dataset.remLiveActive = nextLiveAttr;
  }
}

function syncFrontispieceMedia(
  handles: BackdropDomHandles,
  st: BackdropState,
  effHasVideo: boolean,
  canLive: boolean,
  videoCtrl: VideoController
): void {
  const isFrontispiece = st.style === 'frontispiece';
  const effScene = st.effectiveScene;

  if (handles.fsVeilEl) {
    const vm = effScene.frontispieceFrame?.videoVeilMobile || '';
    const vd = effScene.frontispieceFrame?.videoVeilDesktop || '';
    const nextHasVeil = vm || vd ? 'true' : 'false';
    if (handles.fsVeilEl.dataset.hasVideoVeil !== nextHasVeil) {
      handles.fsVeilEl.dataset.hasVideoVeil = nextHasVeil;
    }
    if (vm) handles.fsVeilEl.style.setProperty('--fs-video-veil-mobile', vm);
    else handles.fsVeilEl.style.removeProperty('--fs-video-veil-mobile');
    if (vd) handles.fsVeilEl.style.setProperty('--fs-video-veil-desktop', vd);
    else handles.fsVeilEl.style.removeProperty('--fs-video-veil-desktop');
  }

  const activeAlbumKey = st.isDark ? 'night' : 'day';
  for (const sceneEl of handles.fsScenes) {
    const isMatch =
      isFrontispiece &&
      sceneEl.dataset.fsAlbum === activeAlbumKey &&
      sceneEl.dataset.fsSceneId === st.effectiveSceneId;
    sceneEl.classList.toggle('is-active', isMatch);
    if (isMatch && !document.hidden && !(canLive && effHasVideo)) {
      ensureStaticImgLoaded(sceneEl, true);
    }
  }

  videoCtrl.syncFullscreenVideos(handles.fsVideos, {
    isFrontispiece,
    canLive,
    effectiveSceneId: st.effectiveSceneId,
    isDark: st.isDark,
  });

  const fsCaption =
    st.motion === 'live' && !st.reduced ? effScene.liveCaption || effScene.caption : effScene.caption;
  for (const el of handles.fsCaptionEls) {
    if (el.textContent !== fsCaption) el.textContent = fsCaption;
  }

  const inFsShowcase = isFrontispiece && st.gallery === 'on';
  if (handles.showcaseHud) {
    const nextHidden = String(!inFsShowcase);
    if (handles.showcaseHud.getAttribute('aria-hidden') !== nextHidden) {
      handles.showcaseHud.setAttribute('aria-hidden', nextHidden);
    }
  }
  if (handles.showcaseDismiss) handles.showcaseDismiss.tabIndex = inFsShowcase ? 0 : -1;
}

function syncBookplateAndGallery(
  root: HTMLElement,
  handles: BackdropDomHandles,
  st: BackdropState,
  bpHasVideo: boolean,
  canLive: boolean,
  isDesktop: boolean,
  videoCtrl: VideoController
): void {
  const isBookplate = st.style === 'bookplate';
  const bpScene = st.activeScene;
  const bpLivePlaying = isBookplate && st.gallery === 'off' && canLive && bpHasVideo;
  const bpWebmSrc = bpScene.liveVideoSrc || '';
  const bpMp4Src = bpScene.liveVideoMp4Src || '';
  const bpPosterSrc = bpScene.livePosterSrc || bpScene.staticSrc;
  const bpVideoPos = bpScene.videoPos || bpScene.cornerPos;

  if (isBookplate) {
    if (root.dataset.pageType === 'home' && (!handles.plateImg || !handles.plateImg.isConnected)) {
      refreshHomePlateHandles(root, handles, videoCtrl);
    }
    if (isDesktop) syncImgElement(handles.cornerImg, bpScene.staticSrc, bpScene.cornerPos);
    syncImgElement(handles.plateImg, bpScene.staticSrc, bpScene.platePos, bpScene.title);
    if (!isDesktop) syncImgElement(handles.colophonImg, bpScene.staticSrc, bpScene.platePos);
  }

  videoCtrl.syncDynamicVideo(
    handles.cornerVideo,
    bpLivePlaying && isDesktop,
    bpWebmSrc,
    bpMp4Src,
    bpPosterSrc,
    bpVideoPos,
    bpScene.id
  );
  videoCtrl.syncDynamicVideo(
    handles.plateVideo,
    bpLivePlaying,
    bpWebmSrc,
    bpMp4Src,
    bpPosterSrc,
    bpVideoPos,
    bpScene.id
  );

  if (handles.plateNoEl && handles.plateNoEl.textContent !== bpScene.plateNo) {
    handles.plateNoEl.textContent = bpScene.plateNo;
  }
  if (handles.plateTitleEl && handles.plateTitleEl.textContent !== bpScene.label) {
    handles.plateTitleEl.textContent = bpScene.label;
  }
  if (handles.colophonPlateEl && handles.colophonPlateEl.textContent !== bpScene.plateNo) {
    handles.colophonPlateEl.textContent = bpScene.plateNo;
  }
  if (handles.colophonTitleEl && handles.colophonTitleEl.textContent !== bpScene.title) {
    handles.colophonTitleEl.textContent = bpScene.title;
  }

  const inLightbox = isBookplate && st.gallery === 'on';
  if (!handles.galleryLightbox) return;

  handles.galleryLightbox.hidden = !inLightbox;
  if (inLightbox) {
    const galleryVideoActive = canLive && bpHasVideo;
    syncImgElement(handles.galleryImg, bpScene.staticSrc, 'center center', bpScene.title);
    handles.galleryStage?.classList.toggle('is-video-active', galleryVideoActive);
    handles.galleryImg?.classList.toggle('is-hidden', galleryVideoActive);
    videoCtrl.syncDynamicVideo(
      handles.galleryVideo,
      galleryVideoActive,
      bpWebmSrc,
      bpMp4Src,
      bpPosterSrc,
      'center center',
      bpScene.id
    );
    if (handles.galleryPlateEl && handles.galleryPlateEl.textContent !== bpScene.plateNo) {
      handles.galleryPlateEl.textContent = bpScene.plateNo;
    }
    const nextCredit = galleryVideoActive ? `${bpScene.credit} · 动态循环` : bpScene.credit;
    if (handles.galleryCreditEl && handles.galleryCreditEl.textContent !== nextCredit) {
      handles.galleryCreditEl.textContent = nextCredit;
    }
    if (handles.galleryTitleEl && handles.galleryTitleEl.textContent !== bpScene.title) {
      handles.galleryTitleEl.textContent = bpScene.title;
    }
  } else {
    handles.galleryStage?.classList.remove('is-video-active');
    handles.galleryImg?.classList.remove('is-hidden');
    videoCtrl.syncDynamicVideo(handles.galleryVideo, false, '', '', '');
  }
  syncBodyScrollLock();
}

function syncControlsUi(handles: BackdropDomHandles, st: BackdropState, liveNow: boolean): void {
  const isFrontispiece = st.style === 'frontispiece';
  const isBookplate = st.style === 'bookplate';
  const effScene = st.effectiveScene;
  const bpScene = st.activeScene;

  const nextNavStatus = isBookplate ? `藏书 · ${bpScene.label}` : `画境 · ${effScene.label}`;
  if (handles.navStatusLabel && handles.navStatusLabel.textContent !== nextNavStatus) {
    handles.navStatusLabel.textContent = nextNavStatus;
  }
  const nextNavShort = isBookplate ? '藏书' : '画境';
  if (handles.navShortLabel && handles.navShortLabel.textContent !== nextNavShort) {
    handles.navShortLabel.textContent = nextNavShort;
  }
  if (handles.popoverStatusEl) {
    const activeLabel = isFrontispiece ? effScene.label : bpScene.label;
    const nextSub = liveNow ? `${activeLabel} · 动态中` : activeLabel;
    if (handles.popoverStatusEl.textContent !== nextSub) handles.popoverStatusEl.textContent = nextSub;
  }
  if (handles.densityLabelEl) {
    const nextDensityText = st.density === 'clear' ? '清晰' : '淡雅';
    if (handles.densityLabelEl.textContent !== nextDensityText) {
      handles.densityLabelEl.textContent = nextDensityText;
    }
  }
  if (handles.densityBtn) {
    handles.densityBtn.setAttribute('aria-pressed', String(st.density === 'clear'));
    handles.densityBtn.title =
      st.density === 'clear' ? '当前：清晰（点击切至淡雅）' : '当前：淡雅（点击切至清晰）';
  }

  const activeSceneForBtns = isFrontispiece ? st.effectiveSceneId : st.activeSceneId;
  for (const btn of handles.styleBtns) setBtnState(btn, btn.dataset.remSetStyle === st.style);
  for (const btn of handles.sceneBtns) setBtnState(btn, btn.dataset.remSetScene === activeSceneForBtns);
  for (const btn of handles.motionBtns) setBtnState(btn, btn.dataset.remSetMotion === st.motion);
  for (const btn of handles.clarityBtns) setBtnState(btn, btn.dataset.remSetClarity === st.clarity);
  for (const btn of handles.densityBtns) setBtnState(btn, btn.dataset.remSetDensity === st.density);
}

export interface BackdropSyncer {
  syncAll: (force?: boolean) => void;
  observeRoot: () => void;
}

export function createBackdropSyncer(
  root: HTMLElement,
  handles: BackdropDomHandles,
  videoCtrl: VideoController,
  particleCtrl: ParticleController
): BackdropSyncer {
  const win = window as RemSyncWindow;
  let isSyncing = false;
  let lastSnapshot = '';

  const observer = new MutationObserver(() => {
    if (!isSyncing) syncAll(false);
  });

  function syncAll(force = false): void {
    if (isSyncing) return;

    const st = readBackdropState(root);
    const isDesktop = window.innerWidth >= 1024;
    const snapshot = [
      st.isDark ? '1' : '0',
      st.style,
      st.dayScene,
      st.nightScene,
      st.motion,
      st.clarity,
      st.density,
      st.gallery,
      st.reduced ? '1' : '0',
      document.hidden ? '1' : '0',
      isDesktop ? '1' : '0',
      st.style === 'bookplate' ? root.dataset.pageType || '' : '',
      videoCtrl.getFailureSnapshotKey(),
    ].join('|');

    if (!force && snapshot === lastSnapshot) return;

    isSyncing = true;
    win.__remSyncCount = (win.__remSyncCount ?? 0) + 1;

    try {
      const canLive = st.motion === 'live' && !st.reduced && !document.hidden;
      const effVideoSrc = videoCtrl.pickVideoSource(
        st.effectiveScene.liveVideoSrc,
        st.effectiveScene.liveVideoMp4Src,
        null
      );
      const bpVideoSrc = videoCtrl.pickVideoSource(
        st.activeScene.liveVideoSrc,
        st.activeScene.liveVideoMp4Src,
        null
      );
      const effHasVideo = Boolean(
        st.effectiveScene.hasLiveVideo &&
          effVideoSrc &&
          !videoCtrl.hasSceneFailed(st.effectiveScene.id)
      );
      const bpHasVideo = Boolean(
        st.activeScene.hasLiveVideo && bpVideoSrc && !videoCtrl.hasSceneFailed(st.activeScene.id)
      );
      const isFrontispiece = st.style === 'frontispiece';
      const liveNow = canLive && (isFrontispiece ? effHasVideo : bpHasVideo);

      syncRootAttributes(root, st, liveNow);
      syncFrontispieceMedia(handles, st, effHasVideo, canLive, videoCtrl);
      syncBookplateAndGallery(root, handles, st, bpHasVideo, canLive, isDesktop, videoCtrl);
      syncControlsUi(handles, st, liveNow);

      const shouldRunParticles = Boolean(
        REM_THEME.particles.enabled &&
          handles.canvas &&
          !document.hidden &&
          !st.reduced &&
          isFrontispiece &&
          st.motion === 'live' &&
          !effHasVideo
      );
      particleCtrl.update({
        shouldRun: shouldRunParticles,
        tone: st.effectiveScene.particleTone,
        alphaScale: st.gallery === 'on' ? 1.08 : 0.86,
      });

      lastSnapshot = snapshot;
      observer.takeRecords();
    } finally {
      isSyncing = false;
    }
  }

  function observeRoot(): void {
    observer.observe(root, {
      attributes: true,
      attributeFilter: [
        'class',
        'data-rem-style',
        'data-rem-day-scene',
        'data-rem-night-scene',
        'data-rem-motion',
        'data-rem-clarity',
        'data-rem-density',
        'data-rem-gallery',
      ],
    });
  }

  return { syncAll, observeRoot };
}
