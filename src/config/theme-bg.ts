/**
 * 雷姆双栖书志背景配置（开屏画境 · 藏书票 · 纯净三态统一配置）
 *
 * 收录 3 套真实画师宽幅原画（含圣堂同源 15s 动态视频 + 深色冬夜飘雪动态）及 1 套官方全身透明立绘：
 * - 形态一 `frontispiece`（开屏画境，默认）：首页透明开屏画窗 + 硫酸纸/薄纱半透明装帧书页
 * - 形态二 `bookplate`（藏书票）：回归原生无框宣纸/深布 + 首页左侧贴入插页 + 右下角羽化浮景/官图立绘
 * - 形态三 `pure`（纯净）：隐藏全部背景、插页、动效与边框，100% 回归原站纯净排版
 *
 * 【如何替换为自己收藏的静态图或动态循环视频？】
 * 1. 将图片（.webp / .png / .jpg / .gif）或无音轨静音循环视频（.webm / .mp4）放入 `public/images/bg/`。
 * 2. 在下方 `REM_THEME.scenes` 中修改对应画境的 `light` / `dark` 路径（或新增条目）：
 *    - 静态图 / GIF：修改 `staticSrc`；
 *    - 动态循环视频：设置 `hasLiveVideo: true`，并填写 `liveVideoSrc` 与首帧占位图 `livePosterSrc`。
 * 3. 可按需微调 `frontispiecePos`（开屏画境焦点）及 `platePos` / `cornerPos`（藏书票插页与右下角焦点）。
 */

export type RemStyleMode = 'frontispiece' | 'bookplate' | 'pure';
export type RemSceneId = 'cathedral' | 'sakura' | 'sunset' | 'official';
export type RemFrontispieceSceneId = 'cathedral' | 'sakura' | 'sunset';
export type RemMotionMode = 'live' | 'still';
export type RemDensityMode = 'clear' | 'subtle';
export type RemGalleryMode = 'off' | 'on';
export type BookplateRenderStyle = 'multiply-paper' | 'feathered-plate' | 'cutout-stand';

export interface SceneThemeMedia {
  /** 静态高清图路径（相对于 public/） */
  staticSrc: string;
  /** 可选循环静音动态视频路径（.webm / .mp4，建议无音轨） */
  liveVideoSrc?: string;
  /** 动态视频首帧占位封面图 */
  livePosterSrc?: string;
  /** 开屏画境中文署名（静态） */
  caption: string;
  /** 开屏画境中文署名（动态开启时） */
  liveCaption?: string;
  /** 开屏画境焦点（桌面 / 移动） */
  frontispiecePos: {
    desktop: string;
    mobile: string;
  };
  /** 藏书票首页左栏贴入插页裁切焦点 */
  platePos: string;
  /** 藏书票桌面端右下角伴读浮景焦点 */
  cornerPos: string;
  /** 藏书票动态视频焦点（缺省回退 cornerPos） */
  videoPos?: string;
  /** 开屏画境融合模式（纯白底水彩樱枝浅色使用 multiply 融纸） */
  frontispieceBlend?: 'normal' | 'multiply';
  /** 开屏画境暗调滤镜预设（晚霞深色转暮光护眼） */
  tonePreset?: 'default' | 'sunset-dusk';
  /** 藏书票渲染风格 */
  bookplateStyle: BookplateRenderStyle;
}

export interface RemSceneConfig {
  id: RemSceneId;
  /** 短标签（2 字，用于顶栏与控制面板） */
  label: string;
  /** 图录完整中文标题 */
  title: string;
  /** 藏书票拉丁图版号 */
  plateNo: string;
  /** 画作来源/工艺注记 */
  credit: string;
  /** 仅在藏书票形态展示（如官方透明全身立绘）；切回开屏画境时自动回退至 defaultScene */
  bookplateOnly?: boolean;
  /** 是否原生附带循环动态视频 */
  hasLiveVideo: boolean;
  /** 开屏画境非视频动态时的微光粒子色系 */
  particleTone: 'petal' | 'sakura' | 'frost';
  light: SceneThemeMedia;
  dark: SceneThemeMedia;
}

export interface RemThemeConfig {
  storageKeys: {
    style: string;
    scene: string;
    motion: string;
    density: string;
  };
  defaults: {
    style: RemStyleMode;
    scene: RemSceneId;
    fallbackFrontispieceScene: RemFrontispieceSceneId;
    motion: RemMotionMode;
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
  scenes: RemSceneConfig[];
}

export const REM_THEME: RemThemeConfig = {
  storageKeys: {
    style: 'rem-style',
    scene: 'rem-scene',
    motion: 'rem-motion',
    density: 'rem-density',
  },
  defaults: {
    style: 'frontispiece',
    scene: 'cathedral',
    fallbackFrontispieceScene: 'cathedral',
    motion: 'live',
    density: 'clear',
  },
  exLibris: {
    latin: 'EX LIBRIS · REM',
  },
  bookplateOpacity: {
    light: { subtle: 0.52, clear: 0.92 },
    dark: { subtle: 0.44, clear: 0.82 },
  },
  particles: {
    enabled: true,
    desktopCount: 24,
    mobileCount: 12,
    maxSpeedY: 0.48,
    iceMotesCount: 8,
  },
  scenes: [
    {
      id: 'cathedral',
      label: '圣堂',
      title: '圣堂柔光花嫁 · 飘瓣星尘',
      plateNo: 'PLATE I',
      credit: 'Shangguan Feiying · 同源动态',
      hasLiveVideo: true,
      particleTone: 'petal',
      light: {
        staticSrc: '/images/bg/day-05-cathedral.webp',
        liveVideoSrc: '/images/bg/day-05-cathedral-live.webm',
        livePosterSrc: '/images/bg/day-05-cathedral-live-poster.webp',
        caption: '圣堂柔光 · 雷姆',
        liveCaption: '圣堂飘瓣 · 动态',
        frontispiecePos: { desktop: '55% 22%', mobile: '56% 32%' },
        platePos: '54% 32%',
        cornerPos: '56% 26%',
        videoPos: '55% 28%',
        frontispieceBlend: 'normal',
        tonePreset: 'default',
        bookplateStyle: 'feathered-plate',
      },
      dark: {
        staticSrc: '/images/bg/night-01-moonlit.webp',
        liveVideoSrc: '/images/bg/night-dyn-snow.webm',
        livePosterSrc: '/images/bg/night-dyn-snow-poster.webp',
        caption: '月下花原 · 雷姆',
        liveCaption: '冬夜飘雪 · 动态',
        frontispiecePos: { desktop: '62% 20%', mobile: '68% 24%' },
        platePos: '68% 36%',
        cornerPos: '70% 34%',
        videoPos: '36% 24%',
        frontispieceBlend: 'normal',
        tonePreset: 'default',
        bookplateStyle: 'feathered-plate',
      },
    },
    {
      id: 'sakura',
      label: '樱枝',
      title: '水彩宣纸樱枝 · 回眸雷姆',
      plateNo: 'PLATE II',
      credit: '水彩原画 · 宣纸渗墨',
      hasLiveVideo: false,
      particleTone: 'sakura',
      light: {
        staticSrc: '/images/bg/day-06-sakura.webp',
        caption: '樱枝宣纸 · 雷姆',
        liveCaption: '樱枝微风 · 柔光',
        frontispiecePos: { desktop: '50% 10%', mobile: '52% 12%' },
        platePos: '52% 24%',
        cornerPos: '53% 18%',
        frontispieceBlend: 'multiply',
        tonePreset: 'default',
        bookplateStyle: 'multiply-paper',
      },
      dark: {
        staticSrc: '/images/bg/night-02-rose.webp',
        caption: '月夜紫薇 · 雷姆',
        liveCaption: '月夜紫薇 · 星尘',
        frontispiecePos: { desktop: '68% 12%', mobile: '76% 16%' },
        platePos: '68% 24%',
        cornerPos: '76% 24%',
        frontispieceBlend: 'normal',
        tonePreset: 'default',
        bookplateStyle: 'feathered-plate',
      },
    },
    {
      id: 'sunset',
      label: '晚霞',
      title: '晚霞云海 · 治愈微笑名画',
      plateNo: 'PLATE III',
      credit: '经典同人原画 · 无损云海',
      hasLiveVideo: false,
      particleTone: 'frost',
      light: {
        staticSrc: '/images/bg/day-09-sunset.webp',
        caption: '晚霞云海 · 雷姆',
        liveCaption: '晚霞云海 · 微光',
        frontispiecePos: { desktop: '50% 10%', mobile: '50% 14%' },
        platePos: '50% 24%',
        cornerPos: '52% 22%',
        frontispieceBlend: 'normal',
        tonePreset: 'default',
        bookplateStyle: 'feathered-plate',
      },
      dark: {
        staticSrc: '/images/bg/day-09-sunset.webp',
        caption: '暮色云海 · 雷姆',
        liveCaption: '暮色云海 · 微光',
        frontispiecePos: { desktop: '50% 10%', mobile: '50% 14%' },
        platePos: '50% 24%',
        cornerPos: '52% 22%',
        frontispieceBlend: 'normal',
        tonePreset: 'sunset-dusk',
        bookplateStyle: 'feathered-plate',
      },
    },
    {
      id: 'official',
      label: '官图',
      title: 'Re:Zero 官网正版 · 透明全身立绘',
      plateNo: 'PLATE IV',
      credit: 'Re:Zero 动画官网正版立绘',
      bookplateOnly: true,
      hasLiveVideo: false,
      particleTone: 'frost',
      light: {
        staticSrc: '/images/bg/stand-official-maid.webp',
        caption: '官网立绘 · 雷姆',
        frontispiecePos: { desktop: '50% 14%', mobile: '50% 14%' },
        platePos: '50% 10%',
        cornerPos: 'center bottom',
        frontispieceBlend: 'normal',
        tonePreset: 'default',
        bookplateStyle: 'cutout-stand',
      },
      dark: {
        staticSrc: '/images/bg/stand-official-maid.webp',
        caption: '官网立绘 · 雷姆',
        frontispiecePos: { desktop: '50% 14%', mobile: '50% 14%' },
        platePos: '50% 10%',
        cornerPos: 'center bottom',
        frontispieceBlend: 'normal',
        tonePreset: 'default',
        bookplateStyle: 'cutout-stand',
      },
    },
  ],
};

export const FRONTISPIECE_SCENES = REM_THEME.scenes.filter((s) => !s.bookplateOnly);

export function getRemScene(id: RemSceneId): RemSceneConfig {
  return REM_THEME.scenes.find((s) => s.id === id) ?? REM_THEME.scenes[0];
}
