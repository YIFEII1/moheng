import { and, eq, inArray, ne } from "drizzle-orm";
import { authenticateRequest } from "./local-auth";
import { getDb } from "./queries/connection";
import { animeProjects, animeSources, comicPages } from "../db/anime-schema";
import { storedFiles } from "../db/schema";
import { storage } from "./lib/storage";

import { readImageDimensions } from "./anime-image-metadata";
import { cleanupUnreferencedReplacedObject } from "./lib/storage-compensation";
import { ComicArchiveError, readComicArchive } from "./anime-archive";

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
  if (source.kind === "comic_archive") {
    const uploadedKeys: string[] = [];
    try {
      const archiveBytes = await storage.readFile({ fileKey: source.fileKey });
      const archive = readComicArchive(archiveBytes);
      const prepared = archive.pages.map((page) => {
        const dimensions = readImageDimensions(page.bytes, page.contentType);
        if (!dimensions || dimensions.width < 1 || dimensions.height < 1 ||
            dimensions.width > 12000 || dimensions.height > 12000 ||
            dimensions.width * dimensions.height > 80_000_000) {
          throw new ComicArchiveError(`漫画页尺寸超出安全限制：${page.name}`);
        }
        return { ...page, width: dimensions.width, height: dimensions.height };
      });

      const savedPages: Array<{
        pageNumber: number; fileKey: string; size: number; name: string;
        contentType: string; width: number; height: number;
      }> = [];

      for (let index = 0; index < prepared.length; index++) {
        const page = prepared[index];
        const leafName = page.name.split("/").pop() ?? `page-${index + 1}.png`;
        const safeLeaf = leafName.replace(/[^\p{L}\p{N}._-]/gu, "_").slice(0, 120) || `page-${index + 1}.png`;
        const saved = await storage.uploadFile({
          fileContent: page.bytes,
          fileName: `u/${user.id}/anime/${source.projectId}/pages/${sourceId}/${index + 1}-${safeLeaf}`,
          contentType: page.contentType,
        });
        uploadedKeys.push(saved.key);
        savedPages.push({
          pageNumber: index + 1, fileKey: saved.key, size: saved.size, name: safeLeaf,
          contentType: page.contentType, width: page.width, height: page.height,
        });
      }

      const obsoleteKeys = await getDb().transaction(async (tx) => {
        // Serialize indexing for this source. The lock is acquired before reading
        // existing page rows, so concurrent first-time imports cannot race the
        // (sourceId, pageNumber) unique key or overwrite each other's snapshot.
        const [lockedSource] = await tx.select({ id: animeSources.id }).from(animeSources)
          .where(and(eq(animeSources.id, sourceId), eq(animeSources.userId, user.id)))
          .limit(1).for("update");
        if (!lockedSource) throw new Error("素材已不存在或无权访问");

        const previousRows = await tx.select({
          id: comicPages.id, pageNumber: comicPages.pageNumber, fileKey: comicPages.fileKey,
        }).from(comicPages).where(and(
          eq(comicPages.sourceId, sourceId), eq(comicPages.userId, user.id),
        ));
        const previousByNumber = new Map(previousRows.map((row) => [row.pageNumber, row.fileKey]));
        for (const page of savedPages) {
          const previous = previousByNumber.has(page.pageNumber);
          if (previous) {
            const previousRow = previousRows.find((row) => row.pageNumber === page.pageNumber);
            if (!previousRow) throw new Error("漫画页索引快照不一致");
            await tx.update(comicPages).set({
              fileKey: page.fileKey, width: page.width, height: page.height, parseStatus: "ready",
            }).where(and(eq(comicPages.id, previousRow.id), eq(comicPages.userId, user.id)));
          } else {
            await tx.insert(comicPages).values({
              projectId: source.projectId, sourceId, userId: user.id, pageNumber: page.pageNumber,
              fileKey: page.fileKey, width: page.width, height: page.height, parseStatus: "ready",
            });
          }
          await tx.insert(storedFiles).values({
            key: page.fileKey, ownerId: user.id, name: page.name, size: page.size,
            contentType: page.contentType, purpose: "anime_source",
          });
        }

        const obsoleteRows = previousRows.filter((row) =>
          row.pageNumber > savedPages.length ||
          savedPages[row.pageNumber - 1]?.fileKey !== row.fileKey,
        );
        const obsoleteKeys = obsoleteRows.map((row) => row.fileKey)
          .filter((key) => !uploadedKeys.includes(key));
        const obsoletePageIds = obsoleteRows
          .filter((row) => row.pageNumber > savedPages.length)
          .map((row) => row.id);
        if (obsoletePageIds.length) {
          await tx.delete(comicPages).where(and(
            eq(comicPages.sourceId, sourceId), eq(comicPages.userId, user.id),
            inArray(comicPages.id, obsoletePageIds),
          ));
        }
        await tx.update(animeSources).set({ status: "ready_for_analysis", error: null })
          .where(and(eq(animeSources.id, sourceId), eq(animeSources.userId, user.id)));
        return obsoleteKeys;
      });

      for (const key of obsoleteKeys) {
        await cleanupUnreferencedReplacedObject({
          fileKey: key,
          isReferenced: async () => {
            const [reference] = await getDb().select({ id: comicPages.id }).from(comicPages)
              .where(eq(comicPages.fileKey, key)).limit(1);
            return Boolean(reference);
          },
          deleteFile: (fileKey) => storage.deleteFile({ fileKey }),
          deleteMetadata: async (fileKey) => {
            await getDb().delete(storedFiles).where(eq(storedFiles.key, fileKey));
          },
          onCleanupError: (cleanupError) => {
            console.error("[animeAnalysis] obsolete comic page cleanup failed", {
              sourceId, fileKey: key, error: cleanupError,
            });
          },
        });
      }
      return response(200, { result: {
        sourceId, pageCount: savedPages.length, duplicatePages: archive.duplicatePages,
        ignoredEntries: archive.ignoredEntries, parseStatus: "ready",
      } });
    } catch (error) {
      for (const key of uploadedKeys) {
        try {
          const [reference] = await getDb().select({ id: comicPages.id }).from(comicPages)
            .where(eq(comicPages.fileKey, key)).limit(1);
          if (reference) continue;
          await storage.deleteFile({ fileKey: key });
          await getDb().delete(storedFiles).where(eq(storedFiles.key, key));
        } catch (cleanupError) {
          console.error("[animeAnalysis] derived page compensation failed", {
            sourceId, fileKey: key, error: cleanupError,
          });
        }
      }
      if (error instanceof ComicArchiveError) {
        await getDb().update(animeSources).set({ status: "failed", error: error.message })
          .where(and(
          eq(animeSources.id, sourceId), eq(animeSources.userId, user.id),
          ne(animeSources.status, "ready_for_analysis"),
        )).catch(() => undefined);
        return response(422, { error: error.message });
      }
      console.error("[animeAnalysis] comic archive indexing failed", {
        sourceId, projectId: source.projectId, error: error instanceof Error ? error.message : String(error),
      });
      await getDb().update(animeSources).set({ status: "failed", error: "漫画压缩包页面索引失败" })
        .where(and(
          eq(animeSources.id, sourceId), eq(animeSources.userId, user.id),
          ne(animeSources.status, "ready_for_analysis"),
        )).catch(() => undefined);
      return response(502, { error: "读取漫画压缩包或保存页面索引失败" });
    }
  }

  if (source.kind !== "comic_image") {
    return response(501, { error: "当前解析器仅支持单张漫画图片；PDF、CBZ/ZIP 和视频解析将在后续批次接入" });
  }

  try {
    const bytes = await storage.readFile({ fileKey: source.fileKey });
    const dimensions = readImageDimensions(bytes, source.contentType);
    if (!dimensions || dimensions.width < 1 || dimensions.height < 1 || dimensions.width > 30000 || dimensions.height > 30000) {
      await getDb().update(animeSources).set({ status: "failed", error: "无法读取有效的图片尺寸" })
        .where(and(
          eq(animeSources.id, sourceId), eq(animeSources.userId, user.id),
          ne(animeSources.status, "ready_for_analysis"),
        ));
      return response(422, { error: "图片格式或尺寸无效，无法建立漫画页记录" });
    }

    const result = await getDb().transaction(async tx => {
      const [lockedSource] = await tx.select({ id: animeSources.id }).from(animeSources)
        .where(and(eq(animeSources.id, sourceId), eq(animeSources.userId, user.id)))
        .limit(1).for("update");
      if (!lockedSource) throw new Error("素材已不存在或无权访问");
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
      .where(and(
        eq(animeSources.id, sourceId), eq(animeSources.userId, user.id),
        ne(animeSources.status, "ready_for_analysis"),
      )).catch(() => undefined);
    return response(502, { error: "读取图片或保存页面索引失败" });
  }
}
