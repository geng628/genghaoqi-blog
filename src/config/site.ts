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
  { label: '书桌', href: '/' },
  { label: '随记', href: '/posts/' },
  { label: 'rCore', href: '/rcore/' },
  { label: '标签', href: '/tags/' },
];

export const SERIES_MAP: Record<string, SeriesMeta> = {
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
