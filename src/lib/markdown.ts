export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Safely renders inline backtick code spans inside note titles (e.g. `from_elf`).
 */
export function renderInlineTitle(title: string): string {
  const escaped = escapeHtml(title);
  return escaped.replace(/`([^`]+)`/g, '<code class="title-code">$1</code>');
}

/**
 * Strips inline backticks for plain-text contexts like <title>, OG meta, and RSS.
 */
export function stripTitleMarkdown(title: string): string {
  return title.replace(/`([^`]+)`/g, '$1');
}

/**
 * Strips Markdown formatting into clean plain text for excerpts and full-text search.
 */
export function stripMarkdownToPlainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/^\d+\.\s+/gm, '')
    .replace(/[*_~]+/g, '')
    .replace(/\|/g, ' ')
    .replace(/---+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractExcerpt(markdown: string, customDescription?: string, maxLength = 115): string {
  if (customDescription && customDescription.trim()) {
    return customDescription.trim();
  }
  const plain = stripMarkdownToPlainText(markdown);
  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, maxLength).trimEnd()}…`;
}

export interface ReadingStats {
  wordCount: number;
  readingMinutes: number;
}

export function computeReadingStats(markdown: string): ReadingStats {
  const plain = stripMarkdownToPlainText(markdown);
  const cjkChars = (plain.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
  const latinWords = (plain.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, ' ').match(/[A-Za-z0-9_]+/g) || []).length;
  const wordCount = cjkChars + latinWords;
  const readingMinutes = Math.max(1, Math.round(wordCount / 360));
  return { wordCount, readingMinutes };
}

export function formatDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatMonthDay(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${m}-${d}`;
}
