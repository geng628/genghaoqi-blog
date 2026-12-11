/**
 * RemDualBackdrop 模板渲染期纯辅助（内联 CSS 变量生成、冰晶粒子种子与首帧媒体激活脚本）
 */
import type { RemAlbumScene } from '../../config/theme-bg.ts';

export interface IceMoteSeed {
  left: string;
  bottom: string;
  size: number;
  delay: string;
  duration: string;
  kind: 'diamond' | 'dot';
}

export const ICE_MOTE_SEEDS: readonly IceMoteSeed[] = [
  { left: '16%', bottom: '20%', size: 4, delay: '0s', duration: '8.8s', kind: 'diamond' },
  { left: '28%', bottom: '50%', size: 3, delay: '-2.1s', duration: '9.8s', kind: 'dot' },
  { left: '14%', bottom: '72%', size: 4, delay: '-4.2s', duration: '11.0s', kind: 'diamond' },
  { left: '44%', bottom: '84%', size: 3, delay: '-1.5s', duration: '7.9s', kind: 'dot' },
  { left: '66%', bottom: '86%', size: 3.5, delay: '-5.6s', duration: '10.2s', kind: 'diamond' },
  { left: '84%', bottom: '70%', size: 3, delay: '-3.3s', duration: '8.9s', kind: 'dot' },
  { left: '78%', bottom: '40%', size: 3.5, delay: '-6.4s', duration: '9.5s', kind: 'diamond' },
  { left: '22%', bottom: '34%', size: 2.5, delay: '-0.8s', duration: '7.6s', kind: 'dot' },
];

export function buildFrontispieceLayerStyle(scene: RemAlbumScene): string {
  const vars = [
    `--pos-desktop:${scene.frontispiecePos.desktop}`,
    `--pos-mobile:${scene.frontispiecePos.mobile}`,
  ];
  if (scene.frontispieceVideoPos) {
    vars.push(`--video-pos-desktop:${scene.frontispieceVideoPos.desktop}`);
    vars.push(`--video-pos-mobile:${scene.frontispieceVideoPos.mobile}`);
  }
  const f = scene.frontispieceFrame;
  if (f) {
    if (f.staticHeightMobile) vars.push(`--fs-static-h-mobile:${f.staticHeightMobile}`);
    if (f.staticTopMobile) vars.push(`--fs-static-top-mobile:${f.staticTopMobile}`);
    if (f.staticFilterMobile) vars.push(`--fs-static-filter-mobile:${f.staticFilterMobile}`);
    if (f.videoHeightMobile) vars.push(`--fs-video-h-mobile:${f.videoHeightMobile}`);
    if (f.videoTopMobile) vars.push(`--fs-video-top-mobile:${f.videoTopMobile}`);
    if (f.staticHeightDesktop) vars.push(`--fs-static-h-desktop:${f.staticHeightDesktop}`);
    if (f.staticTopDesktop) vars.push(`--fs-static-top-desktop:${f.staticTopDesktop}`);
    if (f.staticMaskDesktop) vars.push(`--fs-static-mask-desktop:${f.staticMaskDesktop}`);
    if (f.staticFilterDesktop) vars.push(`--fs-static-filter-desktop:${f.staticFilterDesktop}`);
    if (f.videoHeightDesktop) vars.push(`--fs-video-h-desktop:${f.videoHeightDesktop}`);
    if (f.videoTopDesktop) vars.push(`--fs-video-top-desktop:${f.videoTopDesktop}`);
    if (f.staticFilter) vars.push(`--fs-static-filter:${f.staticFilter}`);
  }
  return vars.join(';');
}

export function buildVeilInitStyle(scene: RemAlbumScene): {
  style: string | undefined;
  hasVideoVeil: boolean;
} {
  const frame = scene.frontispieceFrame;
  const parts = [
    frame?.videoVeilMobile ? `--fs-video-veil-mobile:${frame.videoVeilMobile}` : '',
    frame?.videoVeilDesktop ? `--fs-video-veil-desktop:${frame.videoVeilDesktop}` : '',
  ].filter(Boolean);
  return {
    style: parts.length > 0 ? parts.join(';') : undefined,
    hasVideoVeil: parts.length > 0,
  };
}

export const FIRST_PAINT_MEDIA_SCRIPT =
  `(()=>{var d=document.documentElement.dataset,b=document.getElementById('rem-fullscreen-backdrop');if(!b||d.remStyle!=='frontispiece')return;var s=b.querySelector('.backdrop-scene[data-fs-scene-id="'+d.remEffectiveScene+'"]');if(!s)return;s.classList.add('is-active');var veil=b.querySelector('.backdrop-veil');if(veil){var vm=s.dataset.videoVeilMobile||'',vd=s.dataset.videoVeilDesktop||'';veil.dataset.hasVideoVeil=(vm||vd)?'true':'false';if(vm)veil.style.setProperty('--fs-video-veil-mobile',vm);else veil.style.removeProperty('--fs-video-veil-mobile');if(vd)veil.style.setProperty('--fs-video-veil-desktop',vd);else veil.style.removeProperty('--fs-video-veil-desktop')}if(d.remLiveActive==='true'){var v=s.querySelector('video[data-fs-video]');if(v&&v.dataset.poster&&!v.getAttribute('poster'))v.poster=v.dataset.poster}else{var i=s.querySelector('img[data-src]');if(i&&!i.getAttribute('src')){i.fetchPriority='high';i.src=i.dataset.src}}})();`;
