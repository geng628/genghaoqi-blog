/**
 * 全文检索引擎（纯评分/高亮/摘要 + 单例索引预热）
 */
import type { IndexedSearchDoc, SearchDoc } from '../types/search.ts';
import { escapeHtml, isLowBandwidth, scheduleIdle } from './dom-utils.ts';

export function indexSearchDocs(rawDocs: SearchDoc[]): IndexedSearchDoc[] {
  return rawDocs.map((doc) => ({
    ...doc,
    titleLower: doc.title.toLowerCase(),
    tagsLower: doc.tags.join(' ').toLowerCase(),
    bodyLower: doc.body.toLowerCase(),
  }));
}

export function tokenizeQuery(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

export function searchIndexedDocs(
  docs: IndexedSearchDoc[],
  query: string
): { hits: IndexedSearchDoc[]; terms: string[]; statusText: string } {
  const terms = tokenizeQuery(query);
  if (terms.length === 0) {
    return {
      hits: docs.slice(0, 8),
      terms,
      statusText: `共收录 ${docs.length} 篇手记（最近更新）`,
    };
  }

  const scored: Array<{ doc: IndexedSearchDoc; score: number }> = [];
  for (const doc of docs) {
    let score = 0;
    let matchedAll = true;
    for (const term of terms) {
      const inTitle = doc.titleLower.includes(term);
      const inTag = doc.tagsLower.includes(term);
      const inBody = doc.bodyLower.includes(term);
      if (!inTitle && !inTag && !inBody) {
        matchedAll = false;
        break;
      }
      if (inTitle) score += 6;
      if (inTag) score += 4;
      if (inBody) score += 1;
    }
    if (matchedAll && score > 0) {
      scored.push({ doc, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || b.doc.date.localeCompare(a.doc.date));
  const hits = scored.map((item) => item.doc);
  return {
    hits,
    terms,
    statusText: `找到 ${hits.length} 篇匹配手记`,
  };
}

export function highlightTerms(text: string, terms: string[]): string {
  const escapedText = escapeHtml(text);
  const patterns = [...new Set(terms.map((t) => t.trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length)
    .map((t) => escapeHtml(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (patterns.length === 0) return escapedText;
  const regex = new RegExp(`(${patterns.join('|')})`, 'gi');
  return escapedText.replace(regex, '<mark class="search-mark">$1</mark>');
}

export function makeSnippet(doc: IndexedSearchDoc, terms: string[]): string {
  if (terms.length === 0) return doc.excerpt;
  const lowerBody = doc.bodyLower;
  let hitPos = -1;
  for (const t of terms) {
    const idx = lowerBody.indexOf(t);
    if (idx !== -1 && (hitPos === -1 || idx < hitPos)) hitPos = idx;
  }
  if (hitPos === -1) return doc.excerpt;
  const start = Math.max(0, hitPos - 36);
  const end = Math.min(doc.body.length, hitPos + 110);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < doc.body.length ? '…' : '';
  return `${prefix}${doc.body.slice(start, end)}${suffix}`;
}

export function renderSearchHitsHtml(
  hits: IndexedSearchDoc[],
  terms: string[],
  query: string
): string {
  if (hits.length === 0) {
    return `<div class="py-10 text-center text-xs text-[var(--muted)]">未检索到与「${escapeHtml(query)}」相关的内容</div>`;
  }

  return hits
    .map((doc, idx) => {
      const snippet = makeSnippet(doc, terms);
      const tagLine = doc.tags.length > 0 ? ` · ${doc.tags.map((t) => `#${t}`).join(' ')}` : '';
      return `
        <a
          href="${encodeURI(doc.url)}"
          data-hit-idx="${idx}"
          class="search-hit block px-4 py-3 transition-colors ${
            idx === 0 ? 'bg-[var(--code-bg)]' : 'hover:bg-[var(--code-bg)]'
          }"
        >
          <div class="flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--muted)]">
            <span class="truncate">${escapeHtml(doc.sectionLabel)}${escapeHtml(tagLine)}</span>
            <span class="shrink-0 tabular-nums">${escapeHtml(doc.date.replace(/-/g, '.'))}</span>
          </div>
          <div class="font-serif text-[15.5px] font-semibold text-[var(--ink)] mt-0.5 leading-snug">${highlightTerms(doc.title, terms)}</div>
          <div class="text-xs text-[var(--muted)] mt-1 line-clamp-2 leading-relaxed">${highlightTerms(snippet, terms)}</div>
        </a>`;
    })
    .join('');
}

export interface SearchIndexLoader {
  getDocs: () => IndexedSearchDoc[] | null;
  ensureIndex: (onLoading?: () => void) => Promise<IndexedSearchDoc[]>;
  warmIndex: () => void;
  scheduleIdleWarmup: () => void;
}

export function createSearchIndexLoader(): SearchIndexLoader {
  let docs: IndexedSearchDoc[] | null = null;
  let fetchPromise: Promise<IndexedSearchDoc[]> | null = null;
  let idleScheduled = false;

  function ensureIndex(onLoading?: () => void): Promise<IndexedSearchDoc[]> {
    if (docs) return Promise.resolve(docs);
    if (onLoading) onLoading();
    if (fetchPromise) return fetchPromise;

    fetchPromise = fetch('/search-index.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<SearchDoc[]>;
      })
      .then((rawDocs) => {
        docs = indexSearchDocs(rawDocs);
        return docs;
      })
      .catch((err) => {
        fetchPromise = null;
        throw err;
      });

    return fetchPromise;
  }

  function warmIndex(): void {
    if (docs || fetchPromise) return;
    ensureIndex().catch(() => {});
  }

  function scheduleIdleWarmup(): void {
    if (idleScheduled || docs || fetchPromise || isLowBandwidth()) return;
    idleScheduled = true;
    scheduleIdle(warmIndex, 2500, 1500);
  }

  return {
    getDocs: () => docs,
    ensureIndex,
    warmIndex,
    scheduleIdleWarmup,
  };
}
