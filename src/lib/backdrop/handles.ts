/**
 * 背景壳层常驻句柄与首页动态插页句柄管理（切页 0 冗余全树 DOM 扫描）
 */
import type { VideoController } from './video.ts';

export interface BackdropDomHandles {
  controlRoot: HTMLElement | null;
  controlTrigger: HTMLButtonElement | null;
  controlPopover: HTMLElement | null;
  navStatusLabel: HTMLElement | null;
  navShortLabel: HTMLElement | null;
  popoverStatusEl: HTMLElement | null;

  fsScenes: HTMLElement[];
  fsVideos: HTMLVideoElement[];
  fsVeilEl: HTMLElement | null;
  fsCaptionEls: HTMLElement[];
  showcaseDismiss: HTMLButtonElement | null;
  showcaseHud: HTMLElement | null;

  cornerImg: HTMLImageElement | null;
  cornerVideo: HTMLVideoElement | null;
  plateImg: HTMLImageElement | null;
  plateVideo: HTMLVideoElement | null;
  plateNoEl: HTMLElement | null;
  plateTitleEl: HTMLElement | null;
  colophonImg: HTMLImageElement | null;
  colophonPlateEl: HTMLElement | null;
  colophonTitleEl: HTMLElement | null;
  densityBtn: HTMLButtonElement | null;
  densityLabelEl: HTMLElement | null;

  galleryLightbox: HTMLElement | null;
  galleryStage: HTMLElement | null;
  galleryImg: HTMLImageElement | null;
  galleryVideo: HTMLVideoElement | null;
  galleryPlateEl: HTMLElement | null;
  galleryCreditEl: HTMLElement | null;
  galleryTitleEl: HTMLElement | null;

  styleBtns: HTMLButtonElement[];
  sceneBtns: HTMLButtonElement[];
  motionBtns: HTMLButtonElement[];
  clarityBtns: HTMLButtonElement[];
  densityBtns: HTMLButtonElement[];

  canvas: HTMLCanvasElement | null;
}

export function clearHomePlateHandles(handles: BackdropDomHandles): void {
  handles.plateImg = null;
  handles.plateVideo = null;
  handles.plateNoEl = null;
  handles.plateTitleEl = null;
}

export function refreshHomePlateHandles(
  root: HTMLElement,
  handles: BackdropDomHandles,
  videoCtrl: VideoController
): void {
  if (root.dataset.pageType !== 'home') {
    clearHomePlateHandles(handles);
    return;
  }
  const mainEl = document.querySelector<HTMLElement>('main.paper-main');
  handles.plateImg = mainEl?.querySelector<HTMLImageElement>('[data-rem-plate-img]') ?? null;
  handles.plateVideo = mainEl?.querySelector<HTMLVideoElement>('[data-rem-plate-video]') ?? null;
  if (handles.plateVideo) videoCtrl.bindVideoGuards(handles.plateVideo);
  handles.plateNoEl = mainEl?.querySelector<HTMLElement>('[data-rem-plate-no]') ?? null;
  handles.plateTitleEl = mainEl?.querySelector<HTMLElement>('[data-rem-plate-title]') ?? null;
}

export function collectShellHandles(
  root: HTMLElement,
  videoCtrl: VideoController
): BackdropDomHandles {
  const fsVideos = Array.from(document.querySelectorAll<HTMLVideoElement>('[data-fs-video]'));
  for (const v of fsVideos) videoCtrl.bindVideoGuards(v);

  const cornerVideo = document.querySelector<HTMLVideoElement>('[data-rem-corner-video]');
  if (cornerVideo) videoCtrl.bindVideoGuards(cornerVideo);

  const galleryStage = document.getElementById('rem-gallery-stage');
  const galleryImg = document.getElementById('rem-gallery-img') as HTMLImageElement | null;
  const galleryVideo = document.getElementById('rem-gallery-video') as HTMLVideoElement | null;
  if (galleryVideo) {
    videoCtrl.bindVideoGuards(galleryVideo, {
      stage: galleryStage,
      img: galleryImg,
      isGalleryVideo: true,
    });
  }

  const handles: BackdropDomHandles = {
    controlRoot: document.getElementById('rem-control-root'),
    controlTrigger: document.getElementById('rem-control-trigger') as HTMLButtonElement | null,
    controlPopover: document.getElementById('rem-control-popover'),
    navStatusLabel: document.querySelector<HTMLElement>('[data-rem-nav-status]'),
    navShortLabel: document.querySelector<HTMLElement>('[data-rem-nav-short]'),
    popoverStatusEl: document.querySelector<HTMLElement>('[data-rem-popover-status]'),

    fsScenes: Array.from(document.querySelectorAll<HTMLElement>('.backdrop-scene[data-fs-scene-id]')),
    fsVideos,
    fsVeilEl: document.querySelector<HTMLElement>('#rem-fullscreen-backdrop .backdrop-veil'),
    fsCaptionEls: Array.from(
      document.querySelectorAll<HTMLElement>('[data-rem-fs-caption], [data-frontispiece-caption]')
    ),
    showcaseDismiss: document.getElementById('rem-showcase-dismiss') as HTMLButtonElement | null,
    showcaseHud: document.getElementById('rem-showcase-hud'),

    cornerImg: document.querySelector<HTMLImageElement>('[data-rem-corner-img]'),
    cornerVideo,
    plateImg: null,
    plateVideo: null,
    plateNoEl: null,
    plateTitleEl: null,
    colophonImg: document.querySelector<HTMLImageElement>('[data-rem-colophon-img]'),
    colophonPlateEl: document.querySelector<HTMLElement>('[data-rem-colophon-plate]'),
    colophonTitleEl: document.querySelector<HTMLElement>('[data-rem-colophon-title]'),
    densityBtn: document.getElementById('bookplate-density-toggle') as HTMLButtonElement | null,
    densityLabelEl: document.querySelector<HTMLElement>('[data-rem-density-label]'),

    galleryLightbox: document.getElementById('rem-gallery-lightbox'),
    galleryStage,
    galleryImg,
    galleryVideo,
    galleryPlateEl: document.querySelector<HTMLElement>('[data-gallery-plate]'),
    galleryCreditEl: document.querySelector<HTMLElement>('[data-gallery-credit]'),
    galleryTitleEl: document.querySelector<HTMLElement>('[data-gallery-title]'),

    styleBtns: Array.from(document.querySelectorAll<HTMLButtonElement>('[data-rem-set-style]')),
    sceneBtns: Array.from(document.querySelectorAll<HTMLButtonElement>('[data-rem-set-scene]')),
    motionBtns: Array.from(document.querySelectorAll<HTMLButtonElement>('[data-rem-set-motion]')),
    clarityBtns: Array.from(document.querySelectorAll<HTMLButtonElement>('[data-rem-set-clarity]')),
    densityBtns: Array.from(document.querySelectorAll<HTMLButtonElement>('[data-rem-set-density]')),

    canvas: document.getElementById('rem-particle-canvas') as HTMLCanvasElement | null,
  };

  refreshHomePlateHandles(root, handles, videoCtrl);
  return handles;
}
