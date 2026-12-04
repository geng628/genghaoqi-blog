import path from 'node:path';
import { getCollection, type CollectionEntry } from 'astro:content';
import { computeReadingStats, extractExcerpt, stripMarkdownToPlainText, stripTitleMarkdown } from './markdown';

export interface NoteItem {
  entry: CollectionEntry<'notes'>;
  section: string;
  slug: string;
  url: string;
  title: string;
  plainTitle: string;
  date: Date;
  weight: number | undefined;
  tags: string[];
  aliases: string[];
  excerpt: string;
  plainBody: string;
  wordCount: number;
  readingMinutes: number;
}

/**
 * Mirrors Hugo's default URL slug behavior for Chinese/English filenames so
 * existing bookmarks remain intact when migrating from Hugo.
 */
function hugoSlugify(rawName: string): string {
  return rawName
    .trim()
    .toLowerCase()
    .replace(/[`'":：，,。！？!?（）()《》【】\[\]]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function deriveSectionAndSlug(entry: CollectionEntry<'notes'>): { section: string; slug: string } {
  const normalizedPath = (entry.filePath || entry.id).replace(/\\/g, '/');
  const marker = 'src/content/notes/';
  const rel = normalizedPath.includes(marker)
    ? normalizedPath.slice(normalizedPath.indexOf(marker) + marker.length)
    : normalizedPath;

  const segments = rel.split('/').filter(Boolean);
  const section = segments.length > 1 ? segments[0] : 'posts';
  const rest = segments.slice(1);

  let fallbackName = rest[rest.length - 1] || entry.id;
  const ext = path.extname(fallbackName);
  fallbackName = fallbackName.slice(0, fallbackName.length - ext.length);

  if (fallbackName.toLowerCase() === 'index' && rest.length >= 2) {
    fallbackName = rest[rest.length - 2];
  }

  const slug = entry.data.slug?.trim() || hugoSlugify(fallbackName);
  return { section, slug };
}

export async function getAllNotes(): Promise<NoteItem[]> {
  const rawEntries = await getCollection('notes', ({ data }) => {
    return import.meta.env.PROD ? !data.draft : true;
  });

  const items: NoteItem[] = rawEntries.map((entry) => {
    const { section, slug } = deriveSectionAndSlug(entry);
    const body = entry.body || '';
    const { wordCount, readingMinutes } = computeReadingStats(body);
    return {
      entry,
      section,
      slug,
      url: `/${section}/${slug}/`,
      title: entry.data.title,
      plainTitle: stripTitleMarkdown(entry.data.title),
      date: entry.data.date,
      weight: entry.data.weight,
      tags: entry.data.tags || [],
      aliases: entry.data.aliases || [],
      excerpt: extractExcerpt(body, entry.data.description),
      plainBody: stripMarkdownToPlainText(body),
      wordCount,
      readingMinutes,
    };
  });

  return items.sort((a, b) => b.date.getTime() - a.date.getTime());
}

export async function getNotesBySection(section: string): Promise<NoteItem[]> {
  const all = await getAllNotes();
  return all.filter((n) => n.section === section);
}

export function sortByWeightAsc(notes: NoteItem[]): NoteItem[] {
  return [...notes].sort((a, b) => {
    const wa = a.weight ?? Number.MAX_SAFE_INTEGER;
    const wb = b.weight ?? Number.MAX_SAFE_INTEGER;
    if (wa !== wb) return wa - wb;
    return a.date.getTime() - b.date.getTime();
  });
}

export interface TagStat {
  name: string;
  count: number;
}

export async function getAllTags(): Promise<TagStat[]> {
  const all = await getAllNotes();
  const map = new Map<string, number>();
  for (const note of all) {
    for (const tag of note.tags) {
      map.set(tag, (map.get(tag) || 0) + 1);
    }
  }
  return [...map.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));
}

export async function getSiteStats() {
  const all = await getAllNotes();
  const tags = await getAllTags();
  const totalWords = all.reduce((sum, n) => sum + n.wordCount, 0);
  const sections = new Set(all.map((n) => n.section));
  return {
    totalNotes: all.length,
    totalTags: tags.length,
    totalWords,
    totalSections: sections.size,
  };
}

export interface AliasRedirect {
  fromPath: string;
  toUrl: string;
  title: string;
}

export async function getAllAliases(): Promise<AliasRedirect[]> {
  const all = await getAllNotes();
  const redirects: AliasRedirect[] = [];
  for (const note of all) {
    for (const alias of note.aliases) {
      const cleaned = alias.replace(/^\/+|\/+$/g, '');
      if (cleaned) {
        redirects.push({
          fromPath: cleaned,
          toUrl: note.url,
          title: note.plainTitle,
        });
      }
    }
  }
  return redirects;
}
