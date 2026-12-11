import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  escapeHtml,
  renderInlineTitle,
  stripTitleMarkdown,
  stripMarkdownForExcerpt,
  stripMarkdownForSearch,
  extractExcerpt,
  computeReadingStats,
  formatDate,
  formatDotDate,
  formatMonthDay,
} from '../../src/lib/markdown.ts';

describe('markdown.ts 核心纯函数单测', () => {
  it('escapeHtml 正确转义 &, <, >, 双引号与单引号', () => {
    assert.equal(escapeHtml(''), '');
    assert.equal(escapeHtml('纯中文与 ASCII 123'), '纯中文与 ASCII 123');
    assert.equal(
      escapeHtml(`<script data-x="a" onclick='b'>a & b > c</script>`),
      '&lt;script data-x=&quot;a&quot; onclick=&#39;b&#39;&gt;a &amp; b &gt; c&lt;/script&gt;'
    );
    assert.equal(escapeHtml(`'single' "double" <>&`), '&#39;single&#39; &quot;double&quot; &lt;&gt;&amp;');
  });

  it('renderInlineTitle 安全转义 HTML 并渲染行内反引号代码', () => {
    assert.equal(
      renderInlineTitle('rCore 中的 `from_elf`：进程地址空间'),
      'rCore 中的 <code class="title-code">from_elf</code>：进程地址空间'
    );
    assert.equal(
      renderInlineTitle('泛型 `Vec<T>` 与 "双引号" \'单引号\' & `Option<U>`'),
      '泛型 <code class="title-code">Vec&lt;T&gt;</code> 与 &quot;双引号&quot; &#39;单引号&#39; &amp; <code class="title-code">Option&lt;U&gt;</code>'
    );
    assert.equal(renderInlineTitle('普通标题无反引号'), '普通标题无反引号');
  });

  it('stripTitleMarkdown 去除反引号并保留纯文本', () => {
    assert.equal(stripTitleMarkdown('手写 `main.cpp` 与 `epoll`'), '手写 main.cpp 与 epoll');
  });

  it('formatDate / formatDotDate / formatMonthDay 正确补零格式化', () => {
    const early = new Date(2026, 0, 5);
    assert.equal(formatDate(early), '2026-01-05');
    assert.equal(formatDotDate(early), '2026.01.05');
    assert.equal(formatMonthDay(early), '01.05');

    const late = new Date(2026, 11, 25);
    assert.equal(formatDate(late), '2026-12-25');
    assert.equal(formatDotDate(late), '2026.12.25');
    assert.equal(formatMonthDay(late), '12.25');
  });

  it('extractExcerpt 优先使用自定义摘要，缺省时剥离 Markdown 并按长度截断', () => {
    assert.equal(
      extractExcerpt('# 标题\n正文内容', '  自定义摘要内容  '),
      '自定义摘要内容'
    );

    const sampleMd = [
      '# 标题',
      '',
      '这是一段包含 **加粗**、*斜体*、~~删除~~ 与 `snake_case_var` 和 __dunder_name__ 的段落。',
      '',
      '```cpp',
      'int hidden_code_block = 42;',
      '```',
      '',
      '<script>window.__bad = 1;</script>',
      '<style>.x { color: red; }</style>',
      '<svg><rect /></svg>',
      '![配图](img.png)',
      '详情见 [文档链接](https://example.com)。',
    ].join('\n');

    const stripped = stripMarkdownForExcerpt(sampleMd);
    assert.ok(!stripped.includes('hidden_code_block'), '摘要应跳过围栏代码块');
    assert.ok(!stripped.includes('window.__bad'), '摘要应跳过内联 script');
    assert.ok(!stripped.includes('.x { color: red; }'), '摘要应跳过内联 style');
    assert.ok(stripped.includes('snake_case_var'), '应保留行内代码标识符');
    assert.ok(stripped.includes('dunder_name'), '应保留双下划线标识符内容');
    assert.ok(stripped.includes('文档链接'), '应保留链接文字');
    assert.ok(!stripped.includes('https://example.com'), '应剥离链接 URL');

    const shortExcerpt = extractExcerpt(sampleMd, '   ', 200);
    assert.equal(shortExcerpt, stripped);
    assert.ok(!shortExcerpt.endsWith('…'));

    const truncated = extractExcerpt(sampleMd, undefined, 20);
    assert.ok(truncated.endsWith('…'));
    assert.ok(truncated.length <= 21);
  });

  it('stripMarkdownForSearch 保留代码块和标识符供全文检索', () => {
    const md = [
      '## 概述',
      '```rust',
      'fn from_elf_loader() {}',
      '```',
      '<script>alert(1)</script>',
      '![系统调用图](/img/sys.png)',
    ].join('\n');
    const indexed = stripMarkdownForSearch(md);
    assert.ok(indexed.includes('from_elf_loader'), '检索文本应保留代码块函数名');
    assert.ok(indexed.includes('系统调用图'), '检索文本应保留图片 alt 文本');
    assert.ok(!indexed.includes('alert(1)'), '检索文本应移除 script 内容');
  });

  it('computeReadingStats 正确估算中英文字数与最短 1 分钟阅读时长', () => {
    const shortStats = computeReadingStats('你好 world_test');
    assert.equal(shortStats.wordCount, 3);
    assert.equal(shortStats.readingMinutes, 1);

    const longStats = computeReadingStats('字'.repeat(720));
    assert.equal(longStats.wordCount, 720);
    assert.equal(longStats.readingMinutes, 2);
  });
});
