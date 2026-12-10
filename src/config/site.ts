export interface SeriesMeta {
  id: string;
  title: string;
  shortTitle: string;
  badge: string;
  description: string;
  accent: 'terracotta' | 'sage' | 'indigo';
}

export const SITE = {
  title: 'genghaoqi',
  notebookTitle: 'genghaoqi 的笔记书桌',
  description: '记录每天学到的东西——操作系统、数据库内核、源码阅读与折腾随想。',
  tagline: '给自己看的私人技术笔记本，方便随时翻阅与持续输出。',
  url: 'https://genghaoqi.com',
  author: 'genghaoqi',
  githubUrl: 'https://github.com/geng628',
  locale: 'zh-CN',
};

export const NAV_ITEMS = [
  { label: '首页', href: '/' },
  { label: '笔记', href: '/posts/' },
  { label: '专栏', href: '/series/' },
  { label: '标签', href: '/tags/' },
];

export const SERIES_MAP: Record<string, SeriesMeta> = {
  wheels: {
    id: 'wheels',
    title: '拆解经典轮子',
    shortTitle: '造轮子',
    badge: 'BUILD YOUR OWN X',
    description: '不一定逐行手写，但要把 Git、Docker、数据库与编译器这些经典轮子的底层原理拆透。',
    accent: 'terracotta',
  },
  rcore: {
    id: 'rcore',
    title: 'rCore 学习笔记',
    shortTitle: 'rCore',
    badge: 'OS · RISC-V',
    description: '跟着 rCore-Tutorial 从零理解操作系统的章节笔记、汇编解析与文件系统踩坑记录。',
    accent: 'sage',
  },
};

export function getSeriesMeta(section: string): SeriesMeta | undefined {
  return SERIES_MAP[section];
}
