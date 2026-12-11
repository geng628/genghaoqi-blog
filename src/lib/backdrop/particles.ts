/**
 * 开屏画境微光 / 花瓣粒子画布（dpr=1 + 离屏 Sprite 缓存 + 闲置 0x0 显存释放）
 */
import { REM_THEME, type RemAlbumScene } from '../../config/theme-bg.ts';

type ParticleTone = RemAlbumScene['particleTone'];

interface Particle {
  x: number;
  y: number;
  r: number;
  speedY: number;
  drift: number;
  phase: number;
  phaseStep: number;
  alpha: number;
  rot: number;
  rotSpeed: number;
  kind: 'glow' | 'petal' | 'star';
}

interface ToneSprites {
  glow: HTMLCanvasElement;
  star: HTMLCanvasElement;
  petal: HTMLCanvasElement | null;
}

const TONE_PALETTES: Record<ParticleTone, { glow: string; star: string; petal: string | null }> = {
  sakura: { glow: '245, 210, 220', star: '245, 210, 220', petal: '235, 168, 184' },
  petal: { glow: '242, 198, 206', star: '242, 198, 206', petal: '242, 198, 206' },
  frost: { glow: '255, 244, 224', star: '122, 184, 232', petal: null },
  rose: { glow: '192, 168, 238', star: '232, 240, 255', petal: '208, 182, 246' },
  moon: { glow: '242, 230, 204', star: '158, 208, 250', petal: null },
  snow: { glow: '218, 234, 252', star: '218, 234, 252', petal: null },
};

function makeGlowSprite(rgb: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, `rgba(${rgb}, 1)`);
    grad.addColorStop(0.45, `rgba(${rgb}, 0.35)`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
  }
  return c;
}

function makeStarSprite(rgb: string): HTMLCanvasElement {
  const c = makeGlowSprite(rgb);
  const g = c.getContext('2d');
  if (g) {
    g.strokeStyle = `rgba(${rgb}, 0.72)`;
    g.lineWidth = 1.25;
    g.beginPath();
    g.moveTo(5.5, 16);
    g.lineTo(26.5, 16);
    g.moveTo(16, 5.5);
    g.lineTo(16, 26.5);
    g.stroke();
  }
  return c;
}

function makePetalSprite(rgb: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 24;
  c.height = 24;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = `rgba(${rgb}, 0.86)`;
    g.beginPath();
    g.ellipse(12, 12, 9.5, 4.8, 0, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

function createParticle(width: number, height: number, maxSpeedY: number, randomY: boolean): Particle {
  const roll = Math.random();
  const kind: Particle['kind'] = roll < 0.28 ? 'petal' : roll < 0.52 ? 'star' : 'glow';
  const r = kind === 'petal' ? 2.1 + Math.random() * 1.9 : 1.0 + Math.random() * 1.65;
  return {
    x: Math.random() * Math.max(width, 1),
    y: randomY ? Math.random() * Math.max(height, 1) : -14 - Math.random() * 26,
    r,
    speedY: 0.15 + Math.random() * maxSpeedY,
    drift: (Math.random() - 0.45) * 0.24,
    phase: Math.random() * Math.PI * 2,
    phaseStep: 0.006 + Math.random() * 0.01,
    alpha: 0.2 + Math.random() * 0.34,
    rot: Math.random() * Math.PI * 2,
    rotSpeed: (Math.random() - 0.5) * 0.016,
    kind,
  };
}

export interface ParticleController {
  update: (opts: { shouldRun: boolean; tone: ParticleTone; alphaScale: number }) => void;
  handleResize: () => void;
}

export function createParticleController(
  getCanvas: () => HTMLCanvasElement | null
): ParticleController {
  const cfg = REM_THEME.particles;
  const spriteCache = new Map<ParticleTone, ToneSprites>();
  let rafId = 0;
  let ctx: CanvasRenderingContext2D | null = null;
  let width = 0;
  let height = 0;
  let particles: Particle[] = [];
  let shouldRun = false;
  let alphaScale = 0.86;
  let currentSprites: ToneSprites | null = null;

  function getToneSprites(tone: ParticleTone): ToneSprites {
    const cached = spriteCache.get(tone);
    if (cached) return cached;
    const palette = TONE_PALETTES[tone] ?? TONE_PALETTES.snow;
    const sprites: ToneSprites = {
      glow: makeGlowSprite(palette.glow),
      star: makeStarSprite(palette.star),
      petal: palette.petal ? makePetalSprite(palette.petal) : null,
    };
    spriteCache.set(tone, sprites);
    return sprites;
  }

  function resizeCanvas(): void {
    const canvas = getCanvas();
    if (!canvas) return;
    width = window.innerWidth;
    height = window.innerHeight;
    if (width <= 0 || height <= 0) return;

    // 柔焦光斑固定 dpr = 1，像素填充量减少 75%，避免高分屏吃满 GPU
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx = canvas.getContext('2d');

    const count = width < 768 ? cfg.mobileCount : cfg.desktopCount;
    if (particles.length !== count) {
      particles = Array.from({ length: count }, () =>
        createParticle(width, height, cfg.maxSpeedY, true)
      );
    }
  }

  function releaseCanvas(): void {
    const canvas = getCanvas();
    if (!canvas) return;
    if (canvas.width !== 0) canvas.width = 0;
    if (canvas.height !== 0) canvas.height = 0;
    if (canvas.style.width !== '0px') canvas.style.width = '0px';
    if (canvas.style.height !== '0px') canvas.style.height = '0px';
    ctx = null;
    width = 0;
    height = 0;
  }

  function stop(): void {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    releaseCanvas();
  }

  function draw(): void {
    if (!shouldRun || !ctx || !currentSprites) {
      stop();
      return;
    }

    ctx.clearRect(0, 0, width, height);
    const sprites = currentSprites;

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      p.phase += p.phaseStep;
      p.y += p.speedY;
      p.x += p.drift + Math.sin(p.phase) * 0.24;
      p.rot += p.rotSpeed;

      if (p.y > height + 18) {
        p.y = -14;
        p.x = Math.random() * width;
      } else if (p.x < -18) {
        p.x = width + 14;
      } else if (p.x > width + 18) {
        p.x = -14;
      }

      const twinkle = 0.72 + 0.28 * Math.sin(p.phase * 1.8);
      ctx.globalAlpha = Math.min(0.72, p.alpha * twinkle * alphaScale);

      if (p.kind === 'petal' && sprites.petal) {
        const sz = p.r * 3.35;
        const half = sz * 0.5;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.drawImage(sprites.petal, -half, -half, sz, sz);
        ctx.restore();
      } else {
        const sprite = p.kind === 'star' ? sprites.star : sprites.glow;
        const sz = p.r * 5.3;
        const half = sz * 0.5;
        ctx.drawImage(sprite, p.x - half, p.y - half, sz, sz);
      }
    }

    ctx.globalAlpha = 1;
    rafId = requestAnimationFrame(draw);
  }

  function start(): void {
    const canvas = getCanvas();
    if (!canvas) return;
    if (!ctx || canvas.width === 0 || canvas.height === 0) resizeCanvas();
    if (ctx && !rafId) rafId = requestAnimationFrame(draw);
  }

  return {
    update(opts): void {
      shouldRun = opts.shouldRun;
      alphaScale = opts.alphaScale;
      if (shouldRun) {
        currentSprites = getToneSprites(opts.tone);
        start();
      } else {
        stop();
      }
    },
    handleResize(): void {
      if (shouldRun && getCanvas()) resizeCanvas();
    },
  };
}
