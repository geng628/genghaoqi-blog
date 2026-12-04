import rss from '@astrojs/rss';
import type { APIRoute } from 'astro';
import { SITE } from '../config/site';
import { getAllNotes } from '../lib/notes';

export const GET: APIRoute = async (context) => {
  const notes = await getAllNotes();
  return rss({
    title: SITE.title,
    description: SITE.description,
    site: context.site || SITE.url,
    items: notes.map((note) => ({
      title: note.plainTitle,
      pubDate: note.date,
      description: note.excerpt,
      link: encodeURI(note.url),
      categories: note.tags,
    })),
  });
};
