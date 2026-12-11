/**
 * 专栏与随记文章静态路由构建器（收敛 posts / 各专栏 [...slug] 重复路径生成逻辑）
 */
import { getAllAliases, getNotesBySection, type NoteItem } from './notes.ts';

export type NoteRouteProps =
  | {
      kind: 'note';
      note: NoteItem;
      sectionNotes: NoteItem[];
      newerNote?: NoteItem;
      olderNote?: NoteItem;
    }
  | {
      kind: 'redirect';
      toUrl: string;
      title: string;
    };

export async function buildSectionNoteStaticPaths(section: string): Promise<
  Array<{
    params: { slug: string };
    props: NoteRouteProps;
  }>
> {
  const notes = await getNotesBySection(section);
  const prefix = `${section}/`;
  const aliases = (await getAllAliases()).filter((a) => a.fromPath.startsWith(prefix));

  const noteRoutes = notes.map((note, idx) => ({
    params: { slug: note.slug },
    props: {
      kind: 'note' as const,
      note,
      sectionNotes: notes,
      newerNote: notes[idx - 1],
      olderNote: notes[idx + 1],
    },
  }));

  const existingSlugs = new Set(notes.map((n) => n.slug));
  const aliasRoutes = aliases
    .map((a) => ({
      slug: a.fromPath.slice(prefix.length),
      toUrl: a.toUrl,
      title: a.title,
    }))
    .filter((a) => a.slug && !existingSlugs.has(a.slug))
    .map((a) => ({
      params: { slug: a.slug },
      props: {
        kind: 'redirect' as const,
        toUrl: a.toUrl,
        title: a.title,
      },
    }));

  return [...noteRoutes, ...aliasRoutes];
}
