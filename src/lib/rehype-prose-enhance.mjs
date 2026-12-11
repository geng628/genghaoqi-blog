/**
 * 构建期 Markdown / HAST 增强插件（零外部依赖）
 *
 * 在 Astro 构建阶段直接完成长文结构增强，彻底消除客户端 DOM 重建带来的 Long Tasks：
 * 1. 将未包裹的 <table> 包装进 <div class="table-wrap">...</div>
 * 2. 将顶层 <pre>（兼容 Astro Shiki 输出与普通 code.language-*）包装进 .code-frame + 标题栏与复制按钮
 * 3. 为带 id 的 <h2> / <h3> 追加 <a class="heading-anchor" href="#{id}" aria-label="本节链接">#</a>
 *    （同时与 Astro 内置 rehypeHeadingIds 精确兼容，确保 TOC headings[].text 零符号污染）
 */

const HEADING_RE = /^h([1-6])$/;
const LANGUAGE_CLASS_RE = /\blanguage-([^\s]+)/;
const RAW_TAG_RE = /^\n?<.*>\n?$/;
const NON_SLUG_CHARS_RE = /[^\p{L}\p{N}\p{M}\p{Pc} -]/gu;
const RAW_INLINE_SCRIPT_OPEN_RE = /^(\s*)<script(\s[^>]*)?>/i;
const SCRIPT_SRC_ATTR_RE = /\bsrc\s*=/i;
const SCRIPT_TYPE_ATTR_RE = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const CLASSIC_SCRIPT_TYPES = new Set(['', 'text/javascript', 'application/javascript']);

function rewriteRawInlineScript(rawValue) {
  const match = RAW_INLINE_SCRIPT_OPEN_RE.exec(rawValue);
  if (!match) return rawValue;
  const attrs = match[2] || '';
  if (SCRIPT_SRC_ATTR_RE.test(attrs)) return rawValue;
  const typeMatch = SCRIPT_TYPE_ATTR_RE.exec(attrs);
  if (typeMatch) {
    const typeVal = (typeMatch[1] ?? typeMatch[2] ?? typeMatch[3] ?? '').trim().toLowerCase();
    if (!CLASSIC_SCRIPT_TYPES.has(typeVal)) return rawValue;
    const replacedAttrs = attrs.replace(SCRIPT_TYPE_ATTR_RE, 'type="application/x-page-script"');
    return `${match[1]}<script${replacedAttrs}>${rawValue.slice(match[0].length)}`;
  }
  return `${match[1]}<script type="application/x-page-script"${attrs}>${rawValue.slice(match[0].length)}`;
}

function getClassList(node) {
  const props = node?.properties;
  if (!props) return [];
  const raw = props.className ?? props.class;
  if (Array.isArray(raw)) {
    return raw.flatMap((item) => String(item).split(/\s+/)).filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw.split(/\s+/).filter(Boolean);
  }
  return [];
}

function hasClass(node, cls) {
  return getClassList(node).includes(cls);
}

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function createSlugger() {
  const occurrences = Object.create(null);
  return {
    slug(rawText) {
      const base = String(rawText)
        .toLowerCase()
        .replace(NON_SLUG_CHARS_RE, '')
        .replace(/ /g, '-');
      let result = base;
      while (Object.prototype.hasOwnProperty.call(occurrences, result)) {
        occurrences[base] += 1;
        result = `${base}-${occurrences[base]}`;
      }
      occurrences[result] = 0;
      return result.endsWith('-') ? result.slice(0, -1) : result;
    },
  };
}

function extractHeadingText(headingNode) {
  let text = '';
  function collect(node, parentTag) {
    if (!node) return;
    if (node.type === 'text') {
      if (parentTag === 'code' || parentTag === 'pre') {
        text += node.value;
      } else {
        text += node.value.replace(/\{/g, '${');
      }
      return;
    }
    if (node.type === 'raw') {
      if (!RAW_TAG_RE.test(node.value)) {
        text += node.value;
      }
      return;
    }
    if (node.type === 'element' && Array.isArray(node.children)) {
      if (node.tagName === 'a' && hasClass(node, 'heading-anchor')) return;
      for (const child of node.children) {
        collect(child, node.tagName);
      }
    }
  }
  if (Array.isArray(headingNode.children)) {
    for (const child of headingNode.children) {
      collect(child, headingNode.tagName);
    }
  }
  return text;
}

function hasHeadingAnchor(headingNode) {
  if (!Array.isArray(headingNode.children)) return false;
  return headingNode.children.some((child) => {
    if (child?.type === 'element' && child.tagName === 'a' && hasClass(child, 'heading-anchor')) {
      return true;
    }
    if (child?.type === 'raw' && typeof child.value === 'string' && child.value.includes('heading-anchor')) {
      return true;
    }
    return false;
  });
}

function extractPreLanguage(preNode) {
  const props = preNode.properties || {};
  const dataLang = props.dataLanguage ?? props['data-language'];
  if (typeof dataLang === 'string' && dataLang.trim()) {
    const clean = dataLang.trim();
    return clean === 'plaintext' ? 'text' : clean;
  }

  if (Array.isArray(preNode.children)) {
    for (const child of preNode.children) {
      if (child?.type === 'element' && child.tagName === 'code') {
        for (const cls of getClassList(child)) {
          const match = LANGUAGE_CLASS_RE.exec(cls);
          if (match?.[1]) {
            const clean = match[1].trim();
            return clean === 'plaintext' ? 'text' : clean;
          }
        }
      }
    }
  }

  return 'text';
}

function wrapTable(tableNode) {
  return {
    type: 'element',
    tagName: 'div',
    properties: { className: ['table-wrap'] },
    children: [tableNode],
  };
}

function wrapCodeFrame(preNode) {
  const lang = extractPreLanguage(preNode);
  return {
    type: 'element',
    tagName: 'div',
    properties: { className: ['code-frame'] },
    children: [
      {
        type: 'element',
        tagName: 'div',
        properties: { className: ['code-frame-bar'] },
        children: [
          {
            type: 'element',
            tagName: 'span',
            properties: {},
            children: [{ type: 'text', value: lang }],
          },
          {
            type: 'element',
            tagName: 'button',
            properties: {
              type: 'button',
              className: ['code-copy-btn'],
            },
            children: [{ type: 'text', value: '复制' }],
          },
        ],
      },
      preNode,
    ],
  };
}

export function rehypeProseEnhance() {
  return function transformer(tree) {
    if (!tree || !Array.isArray(tree.children)) return;
    const slugger = createSlugger();

    function walk(parent, inCodeFrame, inDiagram) {
      if (!Array.isArray(parent.children)) return;

      for (let i = 0; i < parent.children.length; i += 1) {
        const node = parent.children[i];
        if (!node) continue;

        // 将文章内联经典 <script> 标记为页面级受管脚本，确保首屏直达与 SPA 切页均走统一生命周期与自动清理
        if (node.type === 'raw' && typeof node.value === 'string') {
          const rewritten = rewriteRawInlineScript(node.value);
          if (rewritten !== node.value) {
            node.value = rewritten;
          }
          continue;
        }

        if (node.type !== 'element') continue;

        const tag = node.tagName;
        if (tag === 'script') {
          const props = node.properties || {};
          const hasSrc = Boolean(props.src);
          const rawType = typeof props.type === 'string' ? props.type.trim().toLowerCase() : '';
          if (!hasSrc && CLASSIC_SCRIPT_TYPES.has(rawType)) {
            node.properties = { ...props, type: 'application/x-page-script' };
          }
          continue;
        }
        const isDiagram = inDiagram || (tag === 'figure' && hasClass(node, 'diagram'));
        const isCodeFrame = inCodeFrame || hasClass(node, 'code-frame');

        if (isDiagram) {
          continue;
        }

        // 1. 包裹非嵌套表格
        if (tag === 'table') {
          const parentIsWrap = parent.type === 'element' && hasClass(parent, 'table-wrap');
          if (!parentIsWrap) {
            parent.children[i] = wrapTable(node);
          }
          walk(node, isCodeFrame, false);
          continue;
        }

        // 2. 包裹顶层代码块 <pre>（不重复包裹，也不包裹嵌套在 .code-frame / figure.diagram 内的元素）
        if (tag === 'pre') {
          if (!inCodeFrame) {
            parent.children[i] = wrapCodeFrame(node);
          }
          continue;
        }

        // 3. 为标题生成稳定 id（保持与 Astro rehypeHeadingIds 严格同序），并为 h2 / h3 追加本节锚点
        const headingMatch = HEADING_RE.exec(tag);
        if (headingMatch) {
          const depth = Number.parseInt(headingMatch[1], 10);
          node.properties = node.properties || {};
          if (typeof node.properties.id !== 'string' || !node.properties.id) {
            const headingText = extractHeadingText(node);
            const slug = slugger.slug(headingText);
            if (slug) {
              node.properties.id = slug;
            }
          }

          const id = typeof node.properties.id === 'string' ? node.properties.id : '';
          if ((depth === 2 || depth === 3) && id && !hasHeadingAnchor(node)) {
            node.children = Array.isArray(node.children) ? node.children : [];
            // 使用单行 raw 节点，Astro 的 rehypeHeadingIds 会跳过它（避免污染 TOC headings[].text），
            // 随后的 rehypeRaw 会将其解析为标准 <a> 元素。
            node.children.push({
              type: 'raw',
              value: `<a class="heading-anchor" href="#${escapeAttr(id)}" aria-label="本节链接">#</a>`,
            });
          }
        }

        walk(node, isCodeFrame, false);
      }
    }

    walk(tree, false, false);
  };
}

export default rehypeProseEnhance;
