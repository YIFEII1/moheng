import { authRouter } from "./auth-router";
import { animeRouter } from "./anime-router";
import { chapterRouter } from "./chapter-router";
import { createRouter, publicQuery } from "./middleware";
import { novelRouter } from "./novel-router";
import { researchRouter } from "./research-router";
import { systemRouter } from "./system-router";
import { visualRouter } from "./visual-router";

export const appRouter = createRouter({
  ping: publicQuery.query(() => ({ ok: true, ts: Date.now() })),
  auth: authRouter,
  research: researchRouter,
  novel: novelRouter,
  chapter: chapterRouter,
  visual: visualRouter,
  anime: animeRouter,
  system: systemRouter,
});

export type AppRouter = typeof appRouter;
