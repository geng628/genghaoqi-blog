import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import GithubSlugger from 'github-slugger';

import { rehypeProseEnhance } from '../../src/lib/rehype-prose-enhance.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

function el(tagName, properties = {}, children = []) {
  return { type: 'element', tagName, properties, children };
}

function text(value) {
  return { type: 'text', value };
}

function raw(value) {
  return { type: 'raw', value };
}

function runPlugin(children) {
  const tree = { type: 'root', children };
  rehypeProseEnhance()(tree);
  return tree;
}

describe('rehype-prose-enhance.mjs 构建期 HAST 增强单测', () => {
  it('将顶层 <pre> 包裹为 .code-frame，附带语言标签与复制按钮且不重复包裹', () => {
    const preRust = el('pre', { dataLanguage: 'rust' }, [
      el('code', {}, [text('fn main() {}')]),
    ]);
    const preTs = el('pre', {}, [
      el('code', { className: ['language-typescript'] }, [text('const x: number = 1;')]),
    ]);
    const prePlain = el('pre', { 'data-language': 'plaintext' }, [
      el('code', {}, [text('hello')]),
    ]);
    const preFallback = el('pre', {}, [el('code', {}, [text('raw')])]);

    const tree = runPlugin([preRust, preTs, prePlain, preFallback]);

    const expectedLangs = ['rust', 'typescript', 'text', 'text'];
    assert.equal(tree.children.length, expectedLangs.length);

    tree.children.forEach((frame, idx) => {
      assert.equal(frame.tagName, 'div');
      assert.deepEqual(frame.properties.className, ['code-frame']);
      const [bar, innerPre] = frame.children;
      assert.deepEqual(bar.properties.className, ['code-frame-bar']);
      assert.equal(bar.children[0].tagName, 'span');
      assert.equal(bar.children[0].children[0].value, expectedLangs[idx]);
      assert.equal(bar.children[1].tagName, 'button');
      assert.equal(bar.children[1].properties.type, 'button');
      assert.deepEqual(bar.children[1].properties.className, ['code-copy-btn']);
      assert.equal(bar.children[1].children[0].value, '复制');
      assert.equal(innerPre.tagName, 'pre');
    });

    // 幂等性：再次执行不会二次包裹
    rehypeProseEnhance()(tree);
    assert.equal(tree.children[0].children[1].tagName, 'pre');
  });

  it('将未包裹的 <table> 包装进 .table-wrap，跳过已包裹与 figure.diagram 内部元素', () => {
    const bareTable = el('table', {}, [el('tbody', {}, [])]);
    const wrappedTable = el('div', { className: ['table-wrap'] }, [el('table', {}, [])]);
    const diagram = el('figure', { className: ['diagram'] }, [
      el('pre', {}, [el('code', {}, [text('diagram pre')])]),
      el('table', {}, []),
    ]);

    const tree = runPlugin([bareTable, wrappedTable, diagram]);

    assert.equal(tree.children[0].tagName, 'div');
    assert.deepEqual(tree.children[0].properties.className, ['table-wrap']);
    assert.equal(tree.children[0].children[0].tagName, 'table');

    // 已包裹的表格不会再套一层
    assert.equal(tree.children[1].tagName, 'div');
    assert.equal(tree.children[1].children[0].tagName, 'table');

    // figure.diagram 内部 <pre> 与 <table> 保持原样
    assert.equal(tree.children[2].children[0].tagName, 'pre');
    assert.equal(tree.children[2].children[1].tagName, 'table');
  });

  it('为 h2/h3 注入 .heading-anchor 且生成 id 与 github-slugger 严格一致（含中英、符号、重复标题 -1 后缀）', () => {
    const cases = [
      { tag: 'h1', children: [text('一级标题不注入锚点')], plain: '一级标题不注入锚点', wantAnchor: false },
      { tag: 'h2', children: [text('一、为什么需要页表')], plain: '一、为什么需要页表', wantAnchor: true },
      { tag: 'h2', children: [text('Event Loop & Buffer Design')], plain: 'Event Loop & Buffer Design', wantAnchor: true },
      {
        tag: 'h3',
        children: [text('手写 Redis：'), el('code', {}, [text('main.cpp')]), text(' 与双缓冲')],
        plain: '手写 Redis：main.cpp 与双缓冲',
        wantAnchor: true,
      },
      { tag: 'h2', children: [text('C++ / Rust (v1.80) — 100% 实战')], plain: 'C++ / Rust (v1.80) — 100% 实战', wantAnchor: true },
      { tag: 'h2', children: [text('核心实现')], plain: '核心实现', wantAnchor: true },
      { tag: 'h3', children: [text('核心实现')], plain: '核心实现', wantAnchor: true },
      { tag: 'h3', children: [text('核心实现')], plain: '核心实现', wantAnchor: true },
      { tag: 'h2', children: [text('Setup')], plain: 'Setup', wantAnchor: true },
      { tag: 'h3', children: [text('Setup')], plain: 'Setup', wantAnchor: true },
      { tag: 'h4', children: [text('四级标题不注入锚点')], plain: '四级标题不注入锚点', wantAnchor: false },
    ];

    const slugger = new GithubSlugger();
    const expectedSlugs = cases.map((c) => slugger.slug(c.plain));

    const nodes = cases.map((c) => el(c.tag, {}, c.children));
    const tree = runPlugin(nodes);

    tree.children.forEach((heading, idx) => {
      const expected = expectedSlugs[idx];
      assert.equal(
        heading.properties.id,
        expected,
        `标题 "${cases[idx].plain}" 的 slug 应与 github-slugger 一致`
      );

      const anchorChild = heading.children.find(
        (child) => child.type === 'raw' && child.value.includes('heading-anchor')
      );
      if (cases[idx].wantAnchor) {
        assert.ok(anchorChild, `${cases[idx].tag} 应注入 .heading-anchor`);
        assert.equal(
          anchorChild.value,
          `<a class="heading-anchor" href="#${expected}" aria-label="本节链接">#</a>`
        );
      } else {
        assert.equal(anchorChild, undefined, `${cases[idx].tag} 不应注入 .heading-anchor`);
      }
    });

    // 验证重复标题后缀格式
    assert.equal(tree.children[5].properties.id, '核心实现');
    assert.equal(tree.children[6].properties.id, '核心实现-1');
    assert.equal(tree.children[7].properties.id, '核心实现-2');
    assert.equal(tree.children[8].properties.id, 'setup');
    assert.equal(tree.children[9].properties.id, 'setup-1');

    // 幂等性：再次执行不重复追加 .heading-anchor
    rehypeProseEnhance()(tree);
    const anchorsOnH2 = tree.children[1].children.filter(
      (child) => child.type === 'raw' && child.value.includes('heading-anchor')
    );
    assert.equal(anchorsOnH2.length, 1);
  });

  it('将文章内联经典 <script> 改写为 application/x-page-script，保持外链与 module 脚本不变', () => {
    const tree = runPlugin([
      raw('<script>console.log(1);</script>'),
      raw('<script type="text/javascript">console.log(2);</script>'),
      raw('<script src="/app.js"></script>'),
      raw('<script type="module">import x from "y";</script>'),
      raw('<script type="application/json">{"a":1}</script>'),
      el('script', {}, [text('window.ok = 1;')]),
      el('script', { src: '/ext.js' }, []),
      el('script', { type: 'module' }, [text('export {}')]),
    ]);

    assert.match(tree.children[0].value, /^<script type="application\/x-page-script">/);
    assert.match(tree.children[1].value, /^<script type="application\/x-page-script">/);
    assert.equal(tree.children[2].value, '<script src="/app.js"></script>');
    assert.equal(tree.children[3].value, '<script type="module">import x from "y";</script>');
    assert.equal(tree.children[4].value, '<script type="application/json">{"a":1}</script>');

    assert.equal(tree.children[5].properties.type, 'application/x-page-script');
    assert.equal(tree.children[6].properties.type, undefined);
    assert.equal(tree.children[7].properties.type, 'module');
  });

  it('构建产物 dist/ 所有带 TOC 文章的 headings[].slug 与正文 h2/h3 id 和 .heading-anchor 100% 精确对齐', () => {
    assert.ok(fs.existsSync(DIST_DIR), 'dist/ 目录应存在（请先执行 npm run build）');

    const htmlFiles = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name === 'index.html') htmlFiles.push(full);
      }
    };
    walk(DIST_DIR);

    let checkedArticles = 0;
    let checkedHeadings = 0;

    for (const file of htmlFiles) {
      const html = fs.readFileSync(file, 'utf8');
      if (!html.includes('id="toc-nav"')) continue;
      checkedArticles += 1;

      const rel = path.relative(ROOT_DIR, file);
      const tocSlugs = [...html.matchAll(/data-toc-slug="([^"]+)"/g)].map((m) => m[1]);
      assert.ok(tocSlugs.length > 0, `${rel} 的 #toc-nav 应包含至少一个 slug`);

      for (const slug of tocSlugs) {
        checkedHeadings += 1;
        const escapedSlug = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const headingRe = new RegExp(`<h[23]\\b[^>]*\\bid="${escapedSlug}"[^>]*>`);
        assert.match(
          html,
          headingRe,
          `${rel} 中 TOC slug "${slug}" 在正文找不到对应 id 的 h2/h3`
        );
        const anchorRe = new RegExp(
          `<a\\s+class="heading-anchor"\\s+href="#${escapedSlug}"`
        );
        assert.match(
          html,
          anchorRe,
          `${rel} 中标题 "${slug}" 缺少对应 href 的 .heading-anchor`
        );
      }
    }

    assert.ok(checkedArticles >= 10, `应至少校验 10 篇带 TOC 文章，实际 ${checkedArticles} 篇`);
    assert.ok(checkedHeadings >= 30, `应至少校验 30 个真实标题 slug，实际 ${checkedHeadings} 个`);
  });
});
