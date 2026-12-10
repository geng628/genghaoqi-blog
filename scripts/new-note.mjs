import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SOURCE_DIR = process.env.BLOG_CONTENT_DIR || path.join(os.homedir(), 'blog-content');

const args = process.argv.slice(2);
let title = '';
let section = 'posts';
let slug = '';
let tags = [];

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === '--series' || arg === '--section' || arg === '-s') {
    section = args[++i] || 'posts';
  } else if (arg === '--slug') {
    slug = args[++i] || '';
  } else if (arg === '--tags' || arg === '-t') {
    tags = (args[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
  } else if (!title) {
    title = arg;
  }
}

if (!title) {
  console.error('用法: npm run new -- "文章标题" [--series posts|rcore|wheels] [--slug my-slug] [--tags "OS,Rust"]');
  process.exit(1);
}

const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}:00+08:00`;

const safeFileName = title.replace(/[\/\\:*?"<>|]/g, '-').trim();
const targetDir = path.join(SOURCE_DIR, section);
fs.mkdirSync(targetDir, { recursive: true });
const targetPath = path.join(targetDir, `${safeFileName}.md`);

if (fs.existsSync(targetPath)) {
  console.error(`文件已存在: ${targetPath}`);
  process.exit(1);
}

const lines = [
  '---',
  `title: "${title.replace(/"/g, '\\"')}"`,
  `date: ${dateStr}`,
  'draft: false',
];
if (slug) lines.push(`slug: "${slug}"`);
lines.push(`tags: [${tags.map((t) => `"${t}"`).join(', ')}]`);
lines.push('---', '', '');

fs.writeFileSync(targetPath, lines.join('\n'), 'utf8');
console.log(`已创建新笔记: ${targetPath}`);
