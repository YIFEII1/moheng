import { and, eq } from "drizzle-orm";
import { authenticateRequest } from "./local-auth";
import { getDb } from "./queries/connection";
import { animeProjects, animeSources, comicPages } from "../db/anime-schema";
import { storage } from "./lib/storage";

type Dimensions = { width: number; height: number };

function u24le(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

export function readImageDimensions(bytes: Uint8Array, contentType: string): Dimensions | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (contentType === "image/png" && bytes.length >= 24 &&
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }

  if (contentType === "image/webp" && bytes.length >= 30 &&
      String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") {
    const chunk = String.fromCharCode(...bytes.slice(12, 16));
    if (chunk === "VP8X") return { width: u24le(bytes, 24) + 1, height: u24le(bytes, 27) + 1 };
    if (chunk === "VP8L" && bytes.length >= 25 && bytes[20] === 0x2f) {
      const b1 = bytes[21], b2 = bytes[22], b3 = bytes[23], b4 = bytes[24];
      return {
        width: 1 + b1 + ((b2 & 0x3f) << 8),
        height: 1 + (b2 >> 6) + (b3 << 2) + ((b4 & 0x0f) << 10),
      };
    }
    if (chunk === "VP8 " && bytes.length >= 30 && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      return { width: (bytes[26] | (bytes[27] << 8)) & 0x3fff, height: (bytes[28] | (bytes[29] << 8)) & 0x3fff };
    }
  }

  if (contentType === "image/jpeg" && bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    const sof = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset] !== 0xff) { offset += 1; continue; }
      while (bytes[offset] === 0xff) offset += 1;
      const marker = bytes[offset++];
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > bytes.length) return null;
      const length = (bytes[offset] << 8) | bytes[offset + 1];
      if (length < 2 || offset + length > bytes.length) return null;
      if (sof.has(marker) && length >= 7) {
        return { height: (bytes[offset + 3] << 8) | bytes[offset + 4], width: (bytes[offset + 5] << 8) | bytes[offset + 6] };
      }
      offset += length;
    }
  }
  return null;
}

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
