import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { analyzeSrcFileSizes, DEFAULT_MAX_LINES } from '../../scripts/check-file-sizes.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const SRC_DIR = path.join(ROOT_DIR, 'src');

function walkFiles(dir, extRe, skipPrefix = null) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const walk = (curr) => {
    for (const entry of fs.readdirSync(curr, { withFileTypes: true })) {
      const full = path.join(curr, entry.name);
      const rel = path.relative(ROOT_DIR, full).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        if (skipPrefix && (rel === skipPrefix || rel.startsWith(`${skipPrefix}/`))) continue;
        walk(full);
      } else if (entry.isFile() && extRe.test(entry.name)) {
        out.push({ full, rel });
      }
    }
  };
  walk(dir);
  return out;
}

describe('架构反回归与产物体量守卫', () => {
  it('dist/ 产物包含核心页面与检索索引', () => {
    assert.ok(fs.existsSync(DIST_DIR), 'dist/ 目录不存在，请先执行 npm run build');
    const required = [
      'index.html',
      'posts/index.html',
      'series/index.html',
      'works/index.html',
      'tags/index.html',
      'search-index.json',
      '404.html',
    ];
    for (const rel of required) {
      const full = path.join(DIST_DIR, rel);
      assert.ok(fs.existsSync(full), `缺少核心构建产物：dist/${rel}`);
    }
  });

  it('首页作品入口能定位到作品集，作品的站内链接都有对应页面', () => {
    const home = fs.readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8');
    const works = fs.readFileSync(path.join(DIST_DIR, 'works/index.html'), 'utf8');
    const anchors = [...home.matchAll(/href="\/works\/#([^"]+)"/g)];
    assert.ok(anchors.length > 0);
    for (const [, id] of anchors) {
      assert.ok(works.includes(`id="${id}"`), `作品锚点缺失：${id}`);
    }
    for (const [, article] of works.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/g)) {
      for (const [, url] of article.matchAll(/href="(\/[^"]*)"/g)) {
        assert.ok(fs.existsSync(path.join(DIST_DIR, decodeURI(url), 'index.html')), `缺少站内页面：${url}`);
      }
    }
  });

  it('dist/ 全量静态产物 0 startViewTransition、0 speculationrules、0 装饰性 opacity-45/60/65、0 死变量 --paper-blur-wide', () => {
    const distFiles = walkFiles(DIST_DIR, /\.(?:html|js|mjs|css)$/i);
    assert.ok(distFiles.length > 0, 'dist/ 中应存在可扫描的静态产物');

    const rules = [
      { name: 'startViewTransition', re: /startViewTransition/ },
      { name: 'speculationrules', re: /speculationrules/i },
      { name: '装饰性 opacity-45/60/65', re: /\bopacity-(?:45|60|65)\b/ },
      { name: '死变量 --paper-blur-wide', re: /--paper-blur-wide/ },
    ];

    for (const rule of rules) {
      const hits = [];
      for (const file of distFiles) {
        const content = fs.readFileSync(file.full, 'utf8');
        if (rule.re.test(content)) {
          hits.push(file.rel);
        }
      }
      assert.deepEqual(hits, [], `dist/ 中不应残留 ${rule.name}，命中文件：${hits.join(', ')}`);
    }
  });

  it('src/ 源码 0 装饰性 opacity-45/60/65、0 speculationrules、0 死变量 --paper-blur-wide', () => {
    const srcFiles = walkFiles(SRC_DIR, /\.(?:astro|ts|tsx|js|mjs|cjs|css)$/i, 'src/content');
    assert.ok(srcFiles.length > 0);

    const rules = [
      { name: 'speculationrules', re: /speculationrules/i },
      { name: '装饰性 opacity-45/60/65', re: /\bopacity-(?:45|60|65)\b/ },
      { name: '死变量 --paper-blur-wide', re: /--paper-blur-wide/ },
    ];

    for (const rule of rules) {
      const hits = [];
      for (const file of srcFiles) {
        const content = fs.readFileSync(file.full, 'utf8');
        if (rule.re.test(content)) {
          hits.push(file.rel);
        }
      }
      assert.deepEqual(hits, [], `src/ 中不应残留 ${rule.name}，命中文件：${hits.join(', ')}`);
    }
  });

  it('互动文章《手写 Redis Day 1》内联脚本已被纳管为 application/x-page-script', () => {
    const redisHtmlPath = path.join(DIST_DIR, 'posts/myredis-day1-main-and-buffers/index.html');
    assert.ok(fs.existsSync(redisHtmlPath), '应存在《手写 Redis Day 1》构建产物');
    const html = fs.readFileSync(redisHtmlPath, 'utf8');
    const proseStart = html.indexOf('<div class="prose"');
    const proseEnd = html.indexOf('</article>', proseStart);
    assert.ok(proseStart !== -1 && proseEnd !== -1);
    const proseHtml = html.slice(proseStart, proseEnd);

    const managedMatches = proseHtml.match(/<script\b[^>]*type="application\/x-page-script"/g) || [];
    assert.ok(managedMatches.length >= 1, '正文互动内联脚本应带有 type="application/x-page-script"');

    // 不应存在未带 type 或 text/javascript 的裸内联脚本
    const rawInlineScripts = [...proseHtml.matchAll(/<script(\s[^>]*)?>/gi)].filter((m) => {
      const attrs = m[1] || '';
      if (/\bsrc\s*=/i.test(attrs)) return false;
      const typeMatch = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
      if (!typeMatch) return true;
      const t = (typeMatch[1] ?? typeMatch[2] ?? typeMatch[3] ?? '').trim().toLowerCase();
      return t === '' || t === 'text/javascript' || t === 'application/javascript';
    });
    assert.equal(rawInlineScripts.length, 0, '正文内不应残留未纳管的经典内联 <script>');
  });

  it('src/ 文件体量统计工具可用（设置 STRICT_FILE_SIZE=1 时严格门禁 <= 450 行）', () => {
    const strict =
      process.env.STRICT_FILE_SIZE === '1' || process.argv.includes('--strict-size');
    const report = analyzeSrcFileSizes({ rootDir: ROOT_DIR, maxLines: DEFAULT_MAX_LINES });

    assert.ok(report.totalFiles > 0, '应统计到非空源码文件列表');
    assert.ok(report.totalLines > 0);
    assert.ok(report.maxFile !== null);

    if (strict) {
      assert.equal(
        report.violations.length,
        0,
        `以下文件超过 ${DEFAULT_MAX_LINES} 行红线：\n` +
          report.violations.map((v) => `  - ${v.relPath} (${v.lines} 行)`).join('\n')
      );
    }
  });
});
