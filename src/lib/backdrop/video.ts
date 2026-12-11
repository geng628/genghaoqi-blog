/**
 * 动态壁纸双源（WebM / Safari H.264 MP4）严格互斥播放调度、失败自动降级与跨页不断流守卫
 */

function preferMp4Video(): boolean {
  const ua = navigator.userAgent || '';
  const isWebKitSafari =
    /Safari/i.test(ua) &&
    !/Chrome|Chromium|CriOS|Edg|EdgiOS|OPR|OPiOS|FxiOS|Firefox|Android/i.test(ua);
  const isIOSWebKit =
    /iP(?:hone|ad|od)/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  return isWebKitSafari || isIOSWebKit;
}

export function ensureStaticImgLoaded(sceneEl: HTMLElement | null, highPriority: boolean): void {
  if (!sceneEl) return;
  const img = sceneEl.querySelector<HTMLImageElement>('img.backdrop-media--static');
  if (!img) return;
  const targetSrc = img.dataset.src;
  if (targetSrc && img.getAttribute('src') !== targetSrc) {
    if (highPriority) img.fetchPriority = 'high';
    img.setAttribute('src', targetSrc);
  }
}

export function syncImgElement(
  img: HTMLImageElement | null,
  src: string,
  pos?: string,
  alt?: string
): void {
  if (!img || !src) return;
  if (img.getAttribute('src') !== src) img.setAttribute('src', src);
  if (pos && img.style.objectPosition !== pos) img.style.objectPosition = pos;
  if (typeof alt === 'string' && img.alt !== alt) img.alt = alt;
}

export interface VideoController {
  pickVideoSource: (
    webmSrc?: string,
    mp4Src?: string,
    videoEl?: HTMLVideoElement | null
  ) => string;
  bindVideoGuards: (
    video: HTMLVideoElement,
    galleryRefs?: { stage: HTMLElement | null; img: HTMLImageElement | null; isGalleryVideo: boolean }
  ) => void;
  syncDynamicVideo: (
    video: HTMLVideoElement | null,
    active: boolean,
    webmSrc: string,
    mp4Src: string,
    poster: string,
    pos?: string,
    sceneId?: string
  ) => void;
  syncFullscreenVideos: (
    fsVideos: HTMLVideoElement[],
    opts: { isFrontispiece: boolean; canLive: boolean; effectiveSceneId: string; isDark: boolean }
  ) => void;
  resumeFullscreenVideos: (fsVideos: HTMLVideoElement[]) => void;
  markSwapResumeWindow: (durationMs?: number) => void;
  hasSceneFailed: (sceneId: string) => boolean;
  getFailureSnapshotKey: () => string;
}

export function createVideoController(onFailureSync: () => void): VideoController {
  const failedVideoUrls = new Set<string>();
  const videoFailedScenes = new Set<string>();
  let swapResumeUntil = 0;

  function pickVideoSource(
    webmSrc?: string,
    mp4Src?: string,
    videoEl?: HTMLVideoElement | null
  ): string {
    const preferMp4 =
      preferMp4Video() ||
      Boolean(mp4Src && videoEl && !videoEl.canPlayType('video/webm; codecs="vp9"'));
    const ordered = preferMp4 ? [mp4Src, webmSrc] : [webmSrc, mp4Src];
    for (const candidate of ordered) {
      if (candidate && !failedVideoUrls.has(candidate)) return candidate;
    }
    return '';
  }

  function tryPlay(video: HTMLVideoElement): void {
    if (!video.paused) return;
    const p = video.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  }

  function bindVideoGuards(
    video: HTMLVideoElement,
    galleryRefs?: { stage: HTMLElement | null; img: HTMLImageElement | null; isGalleryVideo: boolean }
  ): void {
    if (video.dataset.remVideoBound === '1') return;
    video.dataset.remVideoBound = '1';

    video.addEventListener('pause', () => {
      if (
        performance.now() < swapResumeUntil &&
        video.dataset.remShouldPlay === 'true' &&
        !document.hidden
      ) {
        tryPlay(video);
      }
    });

    video.addEventListener('error', () => {
      const failedUrl = video.getAttribute('src') || '';
      if (failedUrl) failedVideoUrls.add(failedUrl);

      const fallbackUrl = pickVideoSource(video.dataset.src || '', video.dataset.srcMp4 || '', video);
      if (fallbackUrl && fallbackUrl !== failedUrl) {
        video.setAttribute('src', fallbackUrl);
        video.load();
        if (video.dataset.remShouldPlay === 'true' && !document.hidden) {
          tryPlay(video);
        }
        return;
      }

      const sid = video.dataset.videoScene;
      if (sid) videoFailedScenes.add(sid);

      if (video.hasAttribute('data-fs-video')) {
        ensureStaticImgLoaded(video.closest<HTMLElement>('.backdrop-scene'), true);
      } else {
        video.classList.remove('is-active');
        if (galleryRefs?.isGalleryVideo) {
          galleryRefs.stage?.classList.remove('is-video-active');
          galleryRefs.img?.classList.remove('is-hidden');
        }
      }

      onFailureSync();
    });

    video.addEventListener('playing', () => {
      const sid = video.dataset.videoScene;
      if (sid) videoFailedScenes.delete(sid);
    });
  }

  function syncDynamicVideo(
    video: HTMLVideoElement | null,
    active: boolean,
    webmSrc: string,
    mp4Src: string,
    poster: string,
    pos?: string,
    sceneId?: string
  ): void {
    if (!video) return;
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.playsInline = true;
    video.dataset.src = webmSrc;
    video.dataset.srcMp4 = mp4Src;
    if (sceneId !== undefined) video.dataset.videoScene = sceneId;

    const src = pickVideoSource(webmSrc, mp4Src, video);
    video.dataset.remShouldPlay = active && Boolean(src) ? 'true' : 'false';

    if (active && src) {
      if (pos && video.style.objectPosition !== pos) video.style.objectPosition = pos;
      if (poster && video.getAttribute('poster') !== poster) video.setAttribute('poster', poster);
      if (video.getAttribute('src') !== src) {
        video.setAttribute('src', src);
        video.load();
      }
      video.classList.add('is-active');
      tryPlay(video);
    } else {
      video.classList.remove('is-active');
      if (!video.paused) video.pause();
    }
  }

  function syncFullscreenVideos(
    fsVideos: HTMLVideoElement[],
    opts: { isFrontispiece: boolean; canLive: boolean; effectiveSceneId: string; isDark: boolean }
  ): void {
    for (const video of fsVideos) {
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      const vScene = video.dataset.videoScene || '';
      const matchScene = vScene === opts.effectiveSceneId;
      const matchAlbum = (video.dataset.videoAlbum === 'night') === opts.isDark;
      const shouldPlayFs =
        opts.isFrontispiece &&
        opts.canLive &&
        matchScene &&
        matchAlbum &&
        !videoFailedScenes.has(vScene);
      video.dataset.remShouldPlay = shouldPlayFs ? 'true' : 'false';

      if (shouldPlayFs) {
        const poster = video.dataset.poster;
        if (poster && video.getAttribute('poster') !== poster) {
          video.setAttribute('poster', poster);
        }
        const src = pickVideoSource(video.dataset.src, video.dataset.srcMp4, video);
        if (src && video.getAttribute('src') !== src) {
          video.preload = 'auto';
          video.setAttribute('src', src);
          video.load();
        }
        tryPlay(video);
      } else if (!video.paused) {
        video.pause();
      }
    }
  }

  function resumeFullscreenVideos(fsVideos: HTMLVideoElement[]): void {
    for (const video of fsVideos) {
      if (video.dataset.remShouldPlay === 'true' && video.paused && !document.hidden) {
        tryPlay(video);
      }
    }
  }

  return {
    pickVideoSource,
    bindVideoGuards,
    syncDynamicVideo,
    syncFullscreenVideos,
    resumeFullscreenVideos,
    markSwapResumeWindow: (durationMs = 700) => {
      swapResumeUntil = performance.now() + durationMs;
    },
    hasSceneFailed: (sceneId) => videoFailedScenes.has(sceneId),
    getFailureSnapshotKey: () => `${videoFailedScenes.size}:${failedVideoUrls.size}`,
  };
}
