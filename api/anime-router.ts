import { and, desc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createRouter, authedQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { animeProjects, animeSources } from "../db/anime-schema";
import { storage } from "./lib/storage";
import { animeProjectCreateSchema, animeProjectIdSchema, animeProjectUpdateSchema } from "./anime-contract";

export const animeRouter = createRouter({
  listProjects: authedQuery.query(async ({ ctx }) => {
    return getDb().select().from(animeProjects)
      .where(eq(animeProjects.userId, ctx.user.id))
      .orderBy(desc(animeProjects.updatedAt));
  }),

  listSources: authedQuery.input(animeProjectIdSchema).query(async ({ ctx, input }) => {
    const [project] = await getDb().select({ id: animeProjects.id }).from(animeProjects)
      .where(and(eq(animeProjects.id, input.id), eq(animeProjects.userId, ctx.user.id))).limit(1);
    if (!project) throw new TRPCError({ code: "NOT_FOUND", message: "动漫项目不存在或无权访问" });
    return getDb().select({ id: animeSources.id, kind: animeSources.kind, name: animeSources.name,
      contentType: animeSources.contentType, sizeBytes: animeSources.sizeBytes, rightsStatus: animeSources.rightsStatus,
      status: animeSources.status, createdAt: animeSources.createdAt })
      .from(animeSources).where(and(eq(animeSources.projectId, input.id), eq(animeSources.userId, ctx.user.id)))
      .orderBy(desc(animeSources.createdAt));
  }),

  getSourceUrl: authedQuery.input(z.object({ sourceId: z.number().int().positive() })).query(async ({ ctx, input }) => {
    const [source] = await getDb().select({ fileKey: animeSources.fileKey }).from(animeSources)
      .where(and(eq(animeSources.id, input.sourceId), eq(animeSources.userId, ctx.user.id))).limit(1);
    if (!source) throw new TRPCError({ code: "NOT_FOUND", message: "素材不存在或无权访问" });
    return { url: (await storage.getPresignedUrl({ key: source.fileKey })).url };
  }),

  getProject: authedQuery.input(animeProjectIdSchema).query(async ({ ctx, input }) => {
    const project = await getDb().query.animeProjects.findFirst({
      where: and(eq(animeProjects.id, input.id), eq(animeProjects.userId, ctx.user.id)),
    });
    if (!project) throw new TRPCError({ code: "NOT_FOUND", message: "动漫项目不存在或无权访问" });
    return project;
  }),

  createProject: authedQuery.input(animeProjectCreateSchema).mutation(async ({ ctx, input }) => {
    const [created] = await getDb().insert(animeProjects).values({
      ...input,
      userId: ctx.user.id,
      status: "draft",
    }).$returningId();
    return { id: created.id };
  }),

  updateProject: authedQuery.input(animeProjectUpdateSchema).mutation(async ({ ctx, input }) => {
    const { id, ...values } = input;
    const [existing] = await getDb().select({ id: animeProjects.id })
      .from(animeProjects)
      .where(and(eq(animeProjects.id, id), eq(animeProjects.userId, ctx.user.id)));
    if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "动漫项目不存在或无权访问" });
    if (Object.keys(values).length) {
      await getDb().update(animeProjects).set(values)
        .where(and(eq(animeProjects.id, id), eq(animeProjects.userId, ctx.user.id)));
    }
    return { id, ok: true };
  }),
});
