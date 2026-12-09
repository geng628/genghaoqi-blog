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

function stripEmphasisSafe(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/(^|[\s(（【「])__([^_\n]+)__(?=$|[\s.,!?;:）)】」])/g, '$1$2')
    .replace(/(^|[\s(（【「])_([^_\n]+)_(?=$|[\s.,!?;:）)】」])/g, '$1$2');
}

/**
 * Strips Markdown into clean prose for excerpts and reading-time estimation,
 * skipping large fenced code blocks while preserving snake_case & __ident names.
 */
export function stripMarkdownForExcerpt(markdown: string): string {
  const withoutFences = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return stripEmphasisSafe(
    withoutFences
      .replace(/`([^`]+)`/g, '$1')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/^>\s?/gm, '')
      .replace(/^[-*+]\s+/gm, '')
      .replace(/^\d+\.\s+/gm, '')
      .replace(/\|/g, ' ')
      .replace(/^---+$/gm, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strips Markdown formatting for full-text search indexing while KEEPING
 * code block contents and all snake_case / __dunder identifiers searchable.
 */
export function stripMarkdownForSearch(markdown: string): string {
  return stripEmphasisSafe(
    markdown
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/^```[^\n]*$/gm, ' ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/^>\s?/gm, '')
      .replace(/^[-*+]\s+/gm, '')
      .replace(/^\d+\.\s+/gm, '')
      .replace(/\|/g, ' ')
      .replace(/^---+$/gm, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractExcerpt(markdown: string, customDescription?: string, maxLength = 115): string {
  if (customDescription && customDescription.trim()) {
    return customDescription.trim();
  }
  const plain = stripMarkdownForExcerpt(markdown);
  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, maxLength).trimEnd()}…`;
}

export interface ReadingStats {
  wordCount: number;
  readingMinutes: number;
}

export function computeReadingStats(markdown: string): ReadingStats {
  const plain = stripMarkdownForExcerpt(markdown);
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

export function formatDotDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}.${m}.${d}`;
}

export function formatMonthDay(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${m}.${d}`;
}
