import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const notes = defineCollection({
  loader: glob({
    pattern: '**/*.{md,mdx}',
    base: './src/content/notes',
  }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    draft: z.boolean().optional().default(false),
    slug: z.string().optional(),
    weight: z.number().optional(),
    tags: z.array(z.string()).optional().default([]),
    description: z.string().optional(),
    aliases: z.array(z.string()).optional().default([]),
  }),
});

export const collections = { notes };
