/**
 * 雷姆昼夜双画册运行时状态单一真源（读写 DOM dataset 与持久化 localStorage）
 */
import {
  ALL_SCENES,
  REM_THEME,
  type RemAlbumScene,
  type RemClarityMode,
  type RemDaySceneId,
  type RemDensityMode,
  type RemGalleryMode,
  type RemMotionMode,
  type RemNightSceneId,
  type RemSceneId,
  type RemStyleMode,
} from '../../config/theme-bg.ts';
import { isLowBandwidth, prefersReducedMotion } from '../dom-utils.ts';

export const SCENE_MAP = new Map<RemSceneId, RemAlbumScene>(ALL_SCENES.map((s) => [s.id, s]));

export interface BackdropState {
  style: RemStyleMode;
  dayScene: RemDaySceneId;
  nightScene: RemNightSceneId;
  activeSceneId: RemSceneId;
  activeScene: RemAlbumScene;
  effectiveSceneId: RemSceneId;
  effectiveScene: RemAlbumScene;
  motion: RemMotionMode;
  clarity: RemClarityMode;
  density: RemDensityMode;
  gallery: RemGalleryMode;
  isDark: boolean;
  reduced: boolean;
}

export function isValidDayScene(id: string | undefined | null): id is RemDaySceneId {
  if (!id) return false;
  const hit = SCENE_MAP.get(id as RemSceneId);
  return Boolean(hit && hit.album === 'day');
}

export function isValidNightScene(id: string | undefined | null): id is RemNightSceneId {
  if (!id) return false;
  const hit = SCENE_MAP.get(id as RemSceneId);
  return Boolean(hit && hit.album === 'night');
}

function safeSetStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export function readBackdropState(root: HTMLElement): BackdropState {
  const { defaults } = REM_THEME;

  const rawStyle = root.dataset.remStyle;
  const style: RemStyleMode =
    rawStyle === 'frontispiece' || rawStyle === 'bookplate' ? rawStyle : defaults.style;

  const rawDay = root.dataset.remDayScene;
  const dayScene: RemDaySceneId = isValidDayScene(rawDay) ? rawDay : defaults.dayScene;

  const rawNight = root.dataset.remNightScene;
  const nightScene: RemNightSceneId = isValidNightScene(rawNight) ? rawNight : defaults.nightScene;

  const rawMotion = root.dataset.remMotion;
  const motion: RemMotionMode =
    rawMotion === 'live' || rawMotion === 'still'
      ? rawMotion
      : isLowBandwidth()
        ? 'still'
        : defaults.motion;

  const rawClarity = root.dataset.remClarity;
  const clarity: RemClarityMode =
    rawClarity === 'airy' || rawClarity === 'comfort' ? rawClarity : defaults.clarity;

  const rawDensity = root.dataset.remDensity;
  const density: RemDensityMode =
    rawDensity === 'clear' || rawDensity === 'subtle' ? rawDensity : defaults.density;

  const gallery: RemGalleryMode = root.dataset.remGallery === 'on' ? 'on' : 'off';
  const isDark = root.classList.contains('dark');
  const reduced = prefersReducedMotion();

  const activeSceneId: RemSceneId = isDark ? nightScene : dayScene;
  const activeScene = SCENE_MAP.get(activeSceneId) ?? ALL_SCENES[0];

  const effectiveSceneId: RemSceneId =
    style === 'frontispiece' && activeScene.bookplateOnly
      ? defaults.fallbackDayFrontispiece
      : activeSceneId;
  const effectiveScene = SCENE_MAP.get(effectiveSceneId) ?? activeScene;

  return {
    style,
    dayScene,
    nightScene,
    activeSceneId,
    activeScene,
    effectiveSceneId,
    effectiveScene,
    motion,
    clarity,
    density,
    gallery,
    isDark,
    reduced,
  };
}

export function persistStyle(root: HTMLElement, next: RemStyleMode): void {
  root.dataset.remStyle = next;
  safeSetStorage(REM_THEME.storageKeys.style, next);
}

export function persistScene(root: HTMLElement, next: RemSceneId): boolean {
  const target = SCENE_MAP.get(next);
  if (!target) return false;

  if (target.album === 'night') {
    root.dataset.remNightScene = next;
    safeSetStorage(REM_THEME.storageKeys.nightScene, next);
  } else {
    root.dataset.remDayScene = next;
    safeSetStorage(REM_THEME.storageKeys.dayScene, next);
  }

  const st = readBackdropState(root);
  if (st.gallery === 'off' && !st.isDark && st.style === 'frontispiece' && target.bookplateOnly) {
    persistStyle(root, 'bookplate');
  }
  return true;
}

export function pickRandomOtherScene(root: HTMLElement): RemSceneId | null {
  const st = readBackdropState(root);
  const album = st.isDark ? 'night' : 'day';
  const currentId = st.style === 'frontispiece' ? st.effectiveSceneId : st.activeSceneId;
  const pool = ALL_SCENES.filter((s) => {
    if (s.album !== album) return false;
    if (st.style === 'frontispiece' && s.bookplateOnly) return false;
    return s.id !== currentId;
  });
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)].id;
}

export function persistMotion(root: HTMLElement, next: RemMotionMode): void {
  root.dataset.remMotion = next;
  safeSetStorage(REM_THEME.storageKeys.motion, next);
}

export function persistClarity(root: HTMLElement, next: RemClarityMode): void {
  root.dataset.remClarity = next;
  safeSetStorage(REM_THEME.storageKeys.clarity, next);
}

export function persistDensity(root: HTMLElement, next: RemDensityMode): void {
  root.dataset.remDensity = next;
  safeSetStorage(REM_THEME.storageKeys.density, next);
}

export function persistThemeToggle(root: HTMLElement): void {
  const nextDark = !root.classList.contains('dark');
  root.classList.toggle('dark', nextDark);
  safeSetStorage('theme', nextDark ? 'dark' : 'light');
}

/**
 * 跨标签页 storage 同步：theme 被清空（newValue === null）时回退系统暗黑偏好
 */
export function applyStorageSync(root: HTMLElement, e: StorageEvent): boolean {
  const { storageKeys, defaults } = REM_THEME;

  if (e.key === 'theme') {
    const nextDark =
      e.newValue === 'dark'
        ? true
        : e.newValue === 'light'
          ? false
          : window.matchMedia('(prefers-color-scheme: dark)').matches;
    root.classList.toggle('dark', nextDark);
    return true;
  }
  if (e.key === storageKeys.style) {
    if (e.newValue === 'frontispiece' || e.newValue === 'bookplate') {
      root.dataset.remStyle = e.newValue;
    } else {
      root.dataset.remStyle = defaults.style;
      if (e.newValue !== null) safeSetStorage(storageKeys.style, defaults.style);
    }
    return true;
  }
  if (e.key === storageKeys.dayScene && isValidDayScene(e.newValue)) {
    root.dataset.remDayScene = e.newValue;
    return true;
  }
  if (e.key === storageKeys.nightScene && isValidNightScene(e.newValue)) {
    root.dataset.remNightScene = e.newValue;
    return true;
  }
  if (e.key === storageKeys.motion && (e.newValue === 'live' || e.newValue === 'still')) {
    root.dataset.remMotion = e.newValue;
    return true;
  }
  if (e.key === storageKeys.clarity && (e.newValue === 'airy' || e.newValue === 'comfort')) {
    root.dataset.remClarity = e.newValue;
    return true;
  }
  if (e.key === storageKeys.density && (e.newValue === 'clear' || e.newValue === 'subtle')) {
    root.dataset.remDensity = e.newValue;
    return true;
  }
  return false;
}
