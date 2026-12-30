export interface Work {
  id: string;
  title: string;
  category: string;
  stack: string[];
  description: string;
  illustration?: 'storage' | 'notes' | 'book' | 'discs';
  links: { label: string; href: string; newTab?: boolean }[];
}

// 按展示顺序排列，首页取前三项。id 也是 /works/#id 的永久锚点。
export const WORKS: Work[] = [
  {
    id: 'glass-discs',
    title: '玻璃圆片',
    category: '交互图形',
    stack: ['WebGL', 'GLSL', 'Canvas 2D'],
    illustration: 'discs',
    description: '用光线追踪复现了 ego lite 新标签页上的三枚玻璃圆片。鼠标划过时，圆片依次翻转。即使隔着一段距离移动鼠标，玻璃边缘的反光也会跟着变。',
    links: [
      { label: '在线体验', href: '/works/glass-discs/', newTab: true },
    ],
  },
  {
    id: 'myredis',
    title: 'myredis',
    category: '内存数据库',
    stack: ['C++17', 'epoll / kqueue', 'RESP2'],
    illustration: 'storage',
    description: '从一个只能回显消息的 TCP 服务写起，逐步加上有序集合、键过期和多线程读写。开启 RESP2 后，可以用 redis-cli 直接读写数据。',
    links: [
      { label: '源码', href: 'https://github.com/geng628/myredis' },
      { label: '手写 Redis 笔记', href: '/posts/myredis-day1-main-and-buffers/' },
    ],
  },
  {
    id: 'my-helper',
    title: 'My Helper',
    category: '个人学习助手',
    stack: ['Python', 'Markdown', 'Telegram'],
    illustration: 'notes',
    description: '把对话里交代的事、想看的资料和长期记忆写进本地 Markdown 文件。可以在网页或 Telegram 里和助手聊，也可以直接打开文件修改。',
    links: [
      { label: '源码', href: 'https://github.com/geng628/my-helper' },
      { label: '关于 Agent 记忆', href: '/posts/rag-first-principles-to-agentic-memory/' },
    ],
  },
  {
    id: 'genghaoqi-blog',
    title: '系统工程手记',
    category: '个人博客',
    stack: ['Astro', 'TypeScript', 'Tailwind CSS'],
    illustration: 'book',
    description: '你正在读的这个站。平时用 Markdown 记笔记，构建时生成静态页面和全文索引。翻页时只换正文，背景画面和播放进度都会保留。',
    links: [
      { label: '源码', href: 'https://github.com/geng628/genghaoqi-blog' },
      { label: '翻阅笔记', href: '/posts/' },
    ],
  },
];
