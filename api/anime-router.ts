import { and, desc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createRouter, authedQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { animeProjects } from "../db/anime-schema";
import { animeProjectCreateSchema, animeProjectIdSchema, animeProjectUpdateSchema } from "./anime-contract";

export const animeRouter = createRouter({
  listProjects: authedQuery.query(async ({ ctx }) => {
    return getDb().select().from(animeProjects)
      .where(eq(animeProjects.userId, ctx.user.id))
      .orderBy(desc(animeProjects.updatedAt));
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
