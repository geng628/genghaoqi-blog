import type { APIRoute } from 'astro';
import { getAllNotes } from '../lib/notes';
import { getSeriesMeta } from '../config/site';
import { formatDate } from '../lib/markdown';
import type { SearchDoc } from '../types/search';

export const GET: APIRoute = async () => {
  const notes = await getAllNotes();
  const payload: SearchDoc[] = notes.map((note) => {
    const series = getSeriesMeta(note.section);
    return {
      title: note.plainTitle,
      url: note.url,
      date: formatDate(note.date),
      section: note.section,
      sectionLabel: series ? series.shortTitle : '随记',
      tags: note.tags,
      excerpt: note.excerpt,
      body: note.plainBody,
    };
  });

  return new Response(JSON.stringify(payload), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
};
