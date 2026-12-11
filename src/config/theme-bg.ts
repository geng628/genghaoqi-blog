/**
 * 雷姆昼夜独立双画册 · 双栖书志背景配置
 *
 * 采用「昼间画册 / 夜间画册完全解耦 + 独立持久化偏好」架构，并支持「开屏画境 / 藏书票」双态一键切换：
 * - **昼间画册（浅色宣纸模式）**：
 *   `圣堂`（静图 / 15s 飘瓣动态，默认）｜ `樱枝`（纯白宣纸 multiply 渗印）｜ `晚霞`（云海微笑）｜ `花影`（纯白花影闭目微笑）｜ `暮霞`（暮霞花原逆光花冠）｜ 藏书票独享 `官图`（全身透明立绘）
 * - **夜间画册（深色月岩墨黑模式 `#111318`）**：
 *   `紫薇`（2K 月夜紫薇与白蝶，默认）｜ `花原`（月夜花田逆光侧影）｜ `冬雪`（2K 静图 / 15s 冬夜飘雪动态）｜ `暮霞`（2K 暮霞花原逆光花冠）
 *
 * 【如何自定义替换自己的静态图或动态循环视频？】
 * 1. 将图片（.webp / .png / .jpg / .gif）或无音轨循环静音视频（.webm / .mp4）放入 `public/images/bg/`。
 * 2. 在下方 `DAY_SCENES`（昼间）或 `NIGHT_SCENES`（夜间）中修改对应条目：
 *    - 静态图 / GIF：修改 `staticSrc`；
 *    - 循环动态视频：设置 `hasLiveVideo: true`，填写 `liveVideoSrc` 与首帧占位图 `livePosterSrc`；
 *    - 构图焦点：按需调整 `frontispiecePos`（开屏画境焦点）以及 `platePos` / `cornerPos`（藏书票插页与右下角焦点）。
 */

export type RemStyleMode = 'frontispiece' | 'bookplate';
export type RemDaySceneId = 'cathedral' | 'sakura' | 'sunset' | 'blossom' | 'twilight' | 'official';
export type RemNightSceneId = 'rose' | 'moonlit' | 'winter' | 'night-twilight';
export type RemSceneId = RemDaySceneId | RemNightSceneId;
export type RemMotionMode = 'live' | 'still';
export type RemClarityMode = 'airy' | 'comfort';
export type RemDensityMode = 'clear' | 'subtle';
export type RemGalleryMode = 'off' | 'on';
export type BookplateRenderStyle = 'multiply-paper' | 'feathered-plate' | 'cutout-stand';
export type BookplateTone = 'default' | 'dusk';

export interface RemFrontispieceFrame {
  staticHeightMobile?: string;
  staticTopMobile?: string;
  staticFilterMobile?: string;
  videoHeightMobile?: string;
  videoTopMobile?: string;
  staticHeightDesktop?: string;
  staticTopDesktop?: string;
  staticMaskDesktop?: string;
  staticFilterDesktop?: string;
  videoHeightDesktop?: string;
  videoTopDesktop?: string;
  staticFilter?: string;
  videoVeilMobile?: string;
  videoVeilDesktop?: string;
}

export interface RemAlbumScene {
  id: RemSceneId;
  /** 所属画册：昼间 / 夜间 */
  album: 'day' | 'night';
  /** 顶栏与控制面板短标签（2 字克制书志风） */
  label: string;
  /** 图录完整中文标题 */
  title: string;
  /** 藏书票拉丁图版号（昼间 PLATE I~IV / 夜间 NOCTURNE I~III） */
  plateNo: string;
  /** 画作来源与工艺注记 */
  credit: string;
  /** 仅藏书票形态展示（如昼间官图透明全身立绘）；切回开屏画境时自动回退为对应画册默认画作 */
  bookplateOnly?: boolean;
  /** 是否原生附带无音轨循环动态视频 */
  hasLiveVideo: boolean;
  /** 开屏画境非视频动态时的微光粒子色系 */
  particleTone: 'petal' | 'sakura' | 'frost' | 'rose' | 'moon' | 'snow';
  /** 静态高清图路径（相对于 public/） */
  staticSrc: string;
  /** 可选循环静音动态视频路径（WebM，优先供给 Chromium / Firefox） */
  liveVideoSrc?: string;
  /** 可选 Safari / WebKit VideoToolbox 硬件低功耗直通 H.264 MP4 源 */
  liveVideoMp4Src?: string;
  /** 动态视频首帧占位封面图 */
  livePosterSrc?: string;
  /** 开屏画窗与赏图署名（静态） */
  caption: string;
  /** 开屏画窗与赏图署名（动态开启时） */
  liveCaption?: string;
  /** 开屏画境焦点（桌面 / 移动） */
  frontispiecePos: {
    desktop: string;
    mobile: string;
  };
  /** 开屏画境动态视频焦点（桌面 / 移动，缺省回退 frontispiecePos） */
  frontispieceVideoPos?: {
    desktop: string;
    mobile: string;
  };
  /** 藏书票首页左栏贴入插页裁切焦点 */
  platePos: string;
  /** 藏书票桌面端右下角伴读浮景焦点 */
  cornerPos: string;
  /** 藏书票动态视频焦点（缺省回退 cornerPos） */
  videoPos?: string;
  /** 开屏画境融合模式（昼间纯白樱枝采用 multiply 融纸） */
  frontispieceBlend?: 'normal' | 'multiply';
  /** 开屏画境构图框、遮罩与视频底缘羽化参数（单一真源驱动 CSS 变量，零硬编码场景 ID） */
  frontispieceFrame?: RemFrontispieceFrame;
  /** 藏书票渲染风格 */
  bookplateStyle: BookplateRenderStyle;
  /** 藏书票明暗微调档位（默认 / 暮色压暗） */
  bookplateTone?: BookplateTone;
}

export interface RemThemeConfig {
  storageKeys: {
    style: string;
    dayScene: string;
    nightScene: string;
    motion: string;
    clarity: string;
    density: string;
  };
  defaults: {
    style: RemStyleMode;
    dayScene: RemDaySceneId;
    fallbackDayFrontispiece: 'cathedral' | 'sakura' | 'sunset' | 'blossom' | 'twilight';
    nightScene: RemNightSceneId;
    motion: RemMotionMode;
    clarity: RemClarityMode;
    density: RemDensityMode;
  };
  exLibris: {
    latin: string;
  };
  bookplateOpacity: {
    light: { subtle: number; clear: number };
    dark: { subtle: number; clear: number };
  };
  particles: {
    enabled: boolean;
    desktopCount: number;
    mobileCount: number;
    maxSpeedY: number;
    iceMotesCount: number;
  };
  dayScenes: RemAlbumScene[];
  nightScenes: RemAlbumScene[];
}

const FULL_BLEED_FEATHERED_FRAME: RemFrontispieceFrame = {
  staticHeightDesktop: '100vh',
  staticTopDesktop: '0',
  staticMaskDesktop: 'linear-gradient(180deg, #000 0%, #000 84%, transparent 100%)',
};

export const DAY_SCENES: RemAlbumScene[] = [
  {
    id: 'cathedral',
    album: 'day',
    label: '圣堂',
    title: '圣堂柔光花嫁 · 飘瓣星尘',
    plateNo: 'PLATE I',
    credit: 'Shangguan Feiying · 同源动态',
    hasLiveVideo: true,
    particleTone: 'petal',
    staticSrc: '/images/bg/day-05-cathedral.webp',
    liveVideoSrc: '/images/bg/day-05-cathedral-live.webm',
    liveVideoMp4Src: '/images/bg/day-05-cathedral-live.mp4',
    livePosterSrc: '/images/bg/day-05-cathedral-live-poster.webp',
    caption: '圣堂柔光 · 雷姆',
    liveCaption: '圣堂飘瓣 · 动态',
    frontispiecePos: { desktop: '55% 22%', mobile: '56% 32%' },
    frontispieceVideoPos: { desktop: '55% 40%', mobile: '56% 52%' },
    platePos: '54% 32%',
    cornerPos: '56% 26%',
    videoPos: '55% 28%',
    frontispieceBlend: 'normal',
    frontispieceFrame: {
      staticHeightDesktop: '83vh',
      staticTopDesktop: '-2.5vh',
      staticMaskDesktop: 'linear-gradient(180deg, #000 0%, #000 80%, transparent 100%)',
      videoHeightMobile: 'min(50vh, 410px)',
      videoTopMobile: '-28px',
      videoHeightDesktop: '86vh',
      videoTopDesktop: '-6vh',
      videoVeilMobile:
        'linear-gradient(180deg, rgba(248, 245, 239, 0) 0%, rgba(248, 245, 239, 0) calc(min(50vh, 410px) * 0.7 - 28px), #f8f5ef calc(min(50vh, 410px) - 28px), #f8f5ef 100%)',
      videoVeilDesktop:
        'linear-gradient(180deg, rgba(248, 245, 239, 0) 0%, rgba(248, 245, 239, 0) 64vh, #f8f5ef 80vh, #f8f5ef 100%)',
    },
    bookplateStyle: 'feathered-plate',
  },
  {
    id: 'sakura',
    album: 'day',
    label: '樱枝',
    title: '水彩宣纸樱枝 · 回眸雷姆',
    plateNo: 'PLATE II',
    credit: '水彩原画 · 宣纸渗墨',
    hasLiveVideo: false,
    particleTone: 'sakura',
    staticSrc: '/images/bg/day-06-sakura.webp',
    caption: '樱枝宣纸 · 雷姆',
    liveCaption: '樱枝微风 · 柔光',
    frontispiecePos: { desktop: '50% 10%', mobile: '52% 12%' },
    platePos: '52% 24%',
    cornerPos: '53% 18%',
    frontispieceBlend: 'multiply',
    bookplateStyle: 'multiply-paper',
  },
  {
    id: 'sunset',
    album: 'day',
    label: '晚霞',
    title: '晚霞云海 · 治愈微笑名画',
    plateNo: 'PLATE III',
    credit: '经典同人原画 · 无损云海',
    hasLiveVideo: false,
    particleTone: 'frost',
    staticSrc: '/images/bg/day-09-sunset.webp',
    caption: '晚霞云海 · 雷姆',
    liveCaption: '晚霞云海 · 微光',
    frontispiecePos: { desktop: '50% 10%', mobile: '50% 14%' },
    platePos: '50% 24%',
    cornerPos: '52% 22%',
    frontispieceBlend: 'normal',
    bookplateStyle: 'feathered-plate',
  },
  {
    id: 'blossom',
    album: 'day',
    label: '花影',
    title: '纯白花影 · 闭目微笑女仆',
    plateNo: 'PLATE IV',
    credit: 'chiutake_mina · 柔白花影原画',
    hasLiveVideo: false,
    particleTone: 'sakura',
    staticSrc: '/images/bg/day-v2-07-blossom.webp',
    caption: '纯白花影 · 雷姆',
    liveCaption: '纯白花影 · 落瓣',
    frontispiecePos: { desktop: '64% 16%', mobile: '80% 16%' },
    platePos: '68% 18%',
    cornerPos: '78% 18%',
    frontispieceBlend: 'normal',
    frontispieceFrame: FULL_BLEED_FEATHERED_FRAME,
    bookplateStyle: 'feathered-plate',
  },
  {
    id: 'twilight',
    album: 'day',
    label: '暮霞',
    title: '暮霞花原 · 逆光花冠女仆',
    plateNo: 'PLATE V',
    credit: 'avamone · 2K 暮霞原画',
    hasLiveVideo: false,
    particleTone: 'frost',
    staticSrc: '/images/bg/day-v2-08-twilight.webp',
    caption: '暮霞花原 · 雷姆',
    liveCaption: '暮霞花原 · 微光',
    frontispiecePos: { desktop: '50% 18%', mobile: '50% 18%' },
    platePos: '50% 22%',
    cornerPos: '50% 24%',
    frontispieceBlend: 'normal',
    frontispieceFrame: FULL_BLEED_FEATHERED_FRAME,
    bookplateStyle: 'feathered-plate',
  },
  {
    id: 'official',
    album: 'day',
    label: '官图',
    title: 'Re:Zero 官网正版 · 透明全身立绘',
    plateNo: 'PLATE VI',
    credit: 'Re:Zero 动画官网正版立绘',
    bookplateOnly: true,
    hasLiveVideo: false,
    particleTone: 'frost',
    staticSrc: '/images/bg/stand-official-maid.webp',
    caption: '官网立绘 · 雷姆',
    frontispiecePos: { desktop: '50% 14%', mobile: '50% 14%' },
    platePos: '50% 10%',
    cornerPos: 'center bottom',
    frontispieceBlend: 'normal',
    bookplateStyle: 'cutout-stand',
  },
];

export const NIGHT_SCENES: RemAlbumScene[] = [
  {
    id: 'rose',
    album: 'night',
    label: '紫薇',
    title: '月夜紫薇花庭 · 银蝶微光',
    plateNo: 'NOCTURNE I',
    credit: '2K 夜景原画 · 丁达尔柔光',
    hasLiveVideo: false,
    particleTone: 'rose',
    staticSrc: '/images/bg/night-02-rose.webp',
    caption: '月夜紫薇 · 雷姆',
    liveCaption: '月夜紫薇 · 星尘',
    frontispiecePos: { desktop: '68% 12%', mobile: '76% 16%' },
    platePos: '62% 18%',
    cornerPos: '76% 24%',
    frontispieceBlend: 'normal',
    frontispieceFrame: FULL_BLEED_FEATHERED_FRAME,
    bookplateStyle: 'feathered-plate',
  },
  {
    id: 'moonlit',
    album: 'night',
    label: '花原',
    title: '月下花原 · 暗夜逆光侧影',
    plateNo: 'NOCTURNE II',
    credit: 'azomo · 月夜静谧原画',
    hasLiveVideo: false,
    particleTone: 'moon',
    staticSrc: '/images/bg/night-01-moonlit.webp',
    caption: '月下花原 · 雷姆',
    liveCaption: '月下花原 · 萤光',
    frontispiecePos: { desktop: '62% 18%', mobile: '68% 22%' },
    platePos: '68% 34%',
    cornerPos: '70% 32%',
    frontispieceBlend: 'normal',
    frontispieceFrame: FULL_BLEED_FEATHERED_FRAME,
    bookplateStyle: 'feathered-plate',
  },
  {
    id: 'winter',
    album: 'night',
    label: '冬雪',
    title: '冬夜暮雪 · 暖围巾飘雪循环',
    plateNo: 'NOCTURNE III',
    credit: '2K 原画 · 15s 无音轨动态',
    hasLiveVideo: true,
    particleTone: 'snow',
    staticSrc: '/images/bg/night-04-winter-dusk.webp',
    liveVideoSrc: '/images/bg/night-dyn-snow.webm',
    liveVideoMp4Src: '/images/bg/night-dyn-snow.mp4',
    livePosterSrc: '/images/bg/night-dyn-snow-poster.webp',
    caption: '冬夜暮雪 · 雷姆',
    liveCaption: '冬夜飘雪 · 动态',
    frontispiecePos: { desktop: '24% 34%', mobile: '30% 42%' },
    frontispieceVideoPos: { desktop: '28% 52%', mobile: '32% 24%' },
    platePos: '28% 28%',
    cornerPos: '30% 26%',
    videoPos: '34% 26%',
    frontispieceBlend: 'normal',
    frontispieceFrame: {
      staticHeightMobile: 'min(49vh, 405px)',
      staticTopMobile: '-16px',
      staticFilterMobile: 'brightness(0.92) contrast(1.02)',
      videoHeightMobile: 'min(49vh, 405px)',
      videoTopMobile: '-10px',
      staticHeightDesktop: '85vh',
      staticTopDesktop: '-1vh',
      staticFilterDesktop: 'brightness(0.93) contrast(1.02)',
      staticMaskDesktop:
        'linear-gradient(180deg, rgba(0, 0, 0, 0.92) 0%, #000 10%, #000 76%, transparent 100%)',
      videoHeightDesktop: '84vh',
      videoTopDesktop: '-1vh',
      videoVeilMobile:
        'linear-gradient(180deg, rgba(17, 19, 24, 0.12) 0%, rgba(17, 19, 24, 0.08) calc(min(49vh, 405px) * 0.7 - 10px), #111318 calc(min(49vh, 405px) - 10px), #111318 100%)',
      videoVeilDesktop:
        'linear-gradient(180deg, rgba(17, 19, 24, 0.14) 0%, rgba(17, 19, 24, 0.07) 9vh, rgba(17, 19, 24, 0.07) 61vh, #111318 83vh, #111318 100%)',
    },
    bookplateStyle: 'feathered-plate',
  },
  {
    id: 'night-twilight',
    album: 'night',
    label: '暮霞',
    title: '暮霞花原 · 逆光花冠女仆',
    plateNo: 'NOCTURNE IV',
    credit: 'avamone · 2K 暮夜原画',
    hasLiveVideo: false,
    particleTone: 'rose',
    staticSrc: '/images/bg/day-v2-08-twilight.webp',
    caption: '暮霞夜原 · 雷姆',
    liveCaption: '暮霞夜原 · 星尘',
    frontispiecePos: { desktop: '50% 18%', mobile: '50% 18%' },
    platePos: '50% 22%',
    cornerPos: '50% 24%',
    frontispieceBlend: 'normal',
    frontispieceFrame: {
      ...FULL_BLEED_FEATHERED_FRAME,
      staticFilter: 'brightness(0.86) contrast(1.04) saturate(1.02)',
    },
    bookplateStyle: 'feathered-plate',
    bookplateTone: 'dusk',
  },
];

export const REM_THEME: RemThemeConfig = {
  storageKeys: {
    style: 'rem-style',
    dayScene: 'rem-day-scene',
    nightScene: 'rem-night-scene',
    motion: 'rem-motion',
    clarity: 'rem-clarity',
    density: 'rem-density',
  },
  defaults: {
    style: 'frontispiece',
    dayScene: 'cathedral',
    fallbackDayFrontispiece: 'cathedral',
    nightScene: 'rose',
    motion: 'live',
    clarity: 'airy',
    density: 'clear',
  },
  exLibris: {
    latin: 'EX LIBRIS · REM',
  },
  bookplateOpacity: {
    light: { subtle: 0.56, clear: 0.96 },
    dark: { subtle: 0.50, clear: 0.92 },
  },
  particles: {
    enabled: true,
    desktopCount: 24,
    mobileCount: 12,
    maxSpeedY: 0.46,
    iceMotesCount: 8,
  },
  dayScenes: DAY_SCENES,
  nightScenes: NIGHT_SCENES,
};

export const DAY_FRONTISPIECE_SCENES = DAY_SCENES.filter((s) => !s.bookplateOnly);
export const NIGHT_FRONTISPIECE_SCENES = NIGHT_SCENES.filter((s) => !s.bookplateOnly);
export const ALL_SCENES: RemAlbumScene[] = [...DAY_SCENES, ...NIGHT_SCENES];

export function getDayScene(id: RemDaySceneId): RemAlbumScene {
  return DAY_SCENES.find((s) => s.id === id) ?? DAY_SCENES[0];
}

export function getNightScene(id: RemNightSceneId): RemAlbumScene {
  return NIGHT_SCENES.find((s) => s.id === id) ?? NIGHT_SCENES[0];
}
