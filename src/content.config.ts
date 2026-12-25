import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const reports = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/reports' }),
  schema: z.object({
    title: z.string(),
    subtitle: z.string(),
    category: z.string(),
    readingTime: z.string(),
    publishedAt: z.string(),
    keyTakeaways: z.array(z.string()),
    metrics: z.array(
      z.object({
        label: z.string(),
        value: z.string(),
        delta: z.string(),
      })
    ),
  }),
});

const learn = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/learn' }),
  schema: z.object({
    title: z.string(),
    track: z.enum(['beginner', 'builder', 'skeptic']),
    stepOrder: z.number(),
    summary: z.string(),
    duration: z.string(),
    publishedAt: z.string().optional(),
  }),
});

export const collections = { reports, learn };
