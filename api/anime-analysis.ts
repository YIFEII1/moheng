import { and, eq } from "drizzle-orm";
import { authenticateRequest } from "./local-auth";
import { getDb } from "./queries/connection";
import { animeProjects, animeSources, comicPages } from "../db/anime-schema";
import { storage } from "./lib/storage";

import { readImageDimensions } from "./anime-image-metadata";

function response(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function handleAnimeSourceAnalysis(request: Request, sourceIdValue: string): Promise<Response> {
  let user: Awaited<ReturnType<typeof authenticateRequest>>;
  try { user = await authenticateRequest(request.headers); }
  catch { return response(401, { error: "请先登录" }); }

  const sourceId = Number(sourceIdValue);
  if (!Number.isSafeInteger(sourceId) || sourceId <= 0) return response(400, { error: "素材 ID 无效" });

  const [source] = await getDb().select().from(animeSources)
    .where(and(eq(animeSources.id, sourceId), eq(animeSources.userId, user.id))).limit(1);
  if (!source) return response(404, { error: "素材不存在或无权访问" });
  const [project] = await getDb().select({ id: animeProjects.id, status: animeProjects.status })
    .from(animeProjects).where(and(eq(animeProjects.id, source.projectId), eq(animeProjects.userId, user.id))).limit(1);
  if (!project) return response(404, { error: "动漫项目不存在或无权访问" });
  if (project.status === "archived") return response(409, { error: "已归档项目不能解析素材" });
  if (source.kind !== "comic_image") {
    return response(501, { error: "当前解析器仅支持单张漫画图片；PDF、CBZ/ZIP 和视频解析将在后续批次接入" });
  }

  try {
    const bytes = await storage.readFile({ fileKey: source.fileKey });
    const dimensions = readImageDimensions(bytes, source.contentType);
    if (!dimensions || dimensions.width < 1 || dimensions.height < 1 || dimensions.width > 30000 || dimensions.height > 30000) {
      await getDb().update(animeSources).set({ status: "failed", error: "无法读取有效的图片尺寸" })
        .where(and(eq(animeSources.id, sourceId), eq(animeSources.userId, user.id)));
      return response(422, { error: "图片格式或尺寸无效，无法建立漫画页记录" });
    }

    const result = await getDb().transaction(async tx => {
      const [existing] = await tx.select({ id: comicPages.id }).from(comicPages)
        .where(and(eq(comicPages.sourceId, sourceId), eq(comicPages.userId, user.id))).limit(1);
      if (existing) {
        await tx.update(comicPages).set({ width: dimensions.width, height: dimensions.height, parseStatus: "ready" })
          .where(and(eq(comicPages.id, existing.id), eq(comicPages.userId, user.id)));
      } else {
        await tx.insert(comicPages).values({
          projectId: source.projectId, sourceId, userId: user.id, pageNumber: 1,
          fileKey: source.fileKey, width: dimensions.width, height: dimensions.height, parseStatus: "ready",
        });
      }
      await tx.update(animeSources).set({ status: "ready_for_analysis", error: null })
        .where(and(eq(animeSources.id, sourceId), eq(animeSources.userId, user.id)));
      return { sourceId, pageCount: 1, width: dimensions.width, height: dimensions.height, parseStatus: "ready" };
    });
    return response(200, { result });
  } catch (error) {
    console.error("[animeAnalysis] image page indexing failed", {
      sourceId, projectId: source.projectId, error: error instanceof Error ? error.message : String(error),
    });
    await getDb().update(animeSources).set({ status: "failed", error: "图片读取或页面索引失败" })
      .where(and(eq(animeSources.id, sourceId), eq(animeSources.userId, user.id))).catch(() => undefined);
    return response(502, { error: "读取图片或保存页面索引失败" });
  }
}
