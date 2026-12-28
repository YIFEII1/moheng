import { z } from "zod";

export const animeProjectStatusSchema = z.enum([
  "draft", "sources_imported", "sources_analyzed", "bible_review", "script_review",
  "storyboard_review", "asset_preparation", "shot_package_review", "exported", "archived",
]);

export const animeProjectCreateSchema = z.object({
  title: z.string().trim().min(1).max(180),
  description: z.string().max(10_000).default(""),
  aspectRatio: z.enum(["16:9", "9:16", "1:1", "4:3", "21:9"]).default("16:9"),
  frameRate: z.number().int().min(1).max(120).default(24),
  language: z.string().trim().min(2).max(32).default("zh-CN"),
  targetDurationSeconds: z.number().int().min(1).max(86_400).default(60),
  visualStyle: z.string().max(20_000).default(""),
});

export const animeProjectUpdateSchema = animeProjectCreateSchema.partial().extend({
  id: z.number().int().positive(),
});

export const animeProjectIdSchema = z.object({ id: z.number().int().positive() });

export type AnimeProjectCreateInput = z.infer<typeof animeProjectCreateSchema>;
