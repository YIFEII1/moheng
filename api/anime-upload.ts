import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { authenticateRequest } from "./local-auth";
import { getDb } from "./queries/connection";
import { animeProjects, animeSources, storedFiles } from "../db/schema";
import { storage } from "./lib/storage";
import { persistWithUploadCompensation } from "./lib/storage-compensation";

const MAX_SOURCE_BYTES = 90 * 1024 * 1024;

type SourceKind = "comic_image" | "comic_pdf" | "comic_archive" | "video";
type RightsStatus = "unknown" | "self_owned" | "licensed" | "permission_pending" | "restricted";

function json(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function safeName(input: string): string {
  const normalized = input.split(/[\\/]/).pop() ?? "source";
  const withoutControls = Array.from(normalized).filter(character => {
    const code = character.codePointAt(0) ?? 0;
    return code >= 0x20 && code !== 0x7f;
  }).join("");
  const cleaned = withoutControls.replace(/[^\p{L}\p{N}._ ()-]/gu, "_").slice(0, 180);
  return cleaned && cleaned !== "." && cleaned !== ".." ? cleaned : "source";
}

export function detectSource(fileName: string, bytes: Uint8Array): { kind: SourceKind; contentType: string } | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  const starts = (...values: number[]) => values.every((value, index) => bytes[index] === value);
  const ascii = (start: number, length: number) => new TextDecoder().decode(bytes.slice(start, start + length));

  if (ext === "png" && starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { kind: "comic_image", contentType: "image/png" };
  if ((ext === "jpg" || ext === "jpeg") && starts(0xff, 0xd8, 0xff)) return { kind: "comic_image", contentType: "image/jpeg" };
  if (ext === "webp" && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return { kind: "comic_image", contentType: "image/webp" };
  if (ext === "pdf" && ascii(0, 5) === "%PDF-") return { kind: "comic_pdf", contentType: "application/pdf" };
  if ((ext === "cbz" || ext === "zip") && (starts(0x50, 0x4b, 0x03, 0x04) || starts(0x50, 0x4b, 0x05, 0x06) || starts(0x50, 0x4b, 0x07, 0x08))) return { kind: "comic_archive", contentType: "application/zip" };
  if ((ext === "mp4" || ext === "mov") && ascii(4, 4) === "ftyp") return { kind: "video", contentType: ext === "mov" ? "video/quicktime" : "video/mp4" };
  if (ext === "webm" && starts(0x1a, 0x45, 0xdf, 0xa3)) return { kind: "video", contentType: "video/webm" };
  return null;
}

export async function handleAnimeSourceUpload(request: Request): Promise<Response> {
  let user: Awaited<ReturnType<typeof authenticateRequest>>;
  try {
    user = await authenticateRequest(request.headers);
  } catch {
    return json(401, { error: "请先登录后再导入素材" });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json(400, { error: "无法读取上传表单" });
  }

  const projectId = Number(form.get("projectId"));
  const file = form.get("file");
  if (!Number.isSafeInteger(projectId) || projectId <= 0 || !(file instanceof File)) {
    return json(400, { error: "项目 ID 或文件参数无效" });
  }
  if (file.size <= 0 || file.size > MAX_SOURCE_BYTES) {
    return json(413, { error: "单个素材文件必须大于 0 且不超过 90 MB" });
  }

  const name = safeName(file.name);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectSource(name, bytes);
  if (!detected) {
    return json(415, { error: "文件扩展名与内容不匹配，支持 PNG/JPG/WebP、PDF、CBZ/ZIP、MP4/MOV/WebM" });
  }

  const rightsValue = String(form.get("rightsStatus") ?? "unknown");
  const rightsStatuses: RightsStatus[] = ["unknown", "self_owned", "licensed", "permission_pending", "restricted"];
  if (!rightsStatuses.includes(rightsValue as RightsStatus)) {
    return json(400, { error: "素材授权状态无效" });
  }
  const rightsNote = String(form.get("rightsNote") ?? "").slice(0, 4000);

  const [project] = await getDb().select({ id: animeProjects.id, status: animeProjects.status })
    .from(animeProjects)
    .where(and(eq(animeProjects.id, projectId), eq(animeProjects.userId, user.id)))
    .limit(1);
  if (!project) return json(404, { error: "动漫项目不存在或无权访问" });
  if (project.status === "archived") return json(409, { error: "已归档项目不能继续导入素材" });

  const contentHash = createHash("sha256").update(bytes).digest("hex");
  let saved: Awaited<ReturnType<typeof storage.uploadFile>>;
  try {
    saved = await storage.uploadFile({
      fileContent: bytes,
      fileName: `u/${user.id}/anime/${projectId}/sources/${Date.now()}-${name}`,
      contentType: detected.contentType,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "对象存储上传失败";
    return json(502, { error: message });
  }

  try {
    const source = await persistWithUploadCompensation({
      fileKey: saved.key,
      persist: () => getDb().transaction(async tx => {
        await tx.insert(storedFiles).values({
          key: saved.key,
          ownerId: user.id,
          name,
          size: saved.size,
          contentType: detected.contentType,
          purpose: "anime_source",
        });
        const [created] = await tx.insert(animeSources).values({
          projectId,
          userId: user.id,
          kind: detected.kind,
          name,
          fileKey: saved.key,
          contentType: detected.contentType,
          sizeBytes: saved.size,
          contentHash,
          rightsStatus: rightsValue as RightsStatus,
          rightsNote,
          status: "uploaded",
        }).$returningId();
        if (project.status === "draft") {
          await tx.update(animeProjects).set({ status: "sources_imported" })
            .where(and(eq(animeProjects.id, projectId), eq(animeProjects.userId, user.id), eq(animeProjects.status, "draft")));
        }
        return { id: created.id, kind: detected.kind, name, sizeBytes: saved.size, contentHash };
      }),
      isReferenced: async () => {
        const [row] = await getDb().select({ id: animeSources.id }).from(animeSources).where(eq(animeSources.fileKey, saved.key)).limit(1);
        return Boolean(row);
      },
      deleteFile: fileKey => storage.deleteFile({ fileKey }),
      onCleanupError: cleanupError => console.error("[animeUpload] uploaded object compensation failed", {
        projectId, fileKey: saved.key, error: cleanupError,
      }),
    });
    return json(201, { source });
  } catch (error) {
    console.error("[animeUpload] source metadata persistence failed", {
      projectId, userId: user.id, fileKey: saved.key,
      error: error instanceof Error ? error.message : String(error),
    });
    return json(500, { error: "素材已上传，但元数据保存失败；请稍后检查项目素材列表" });
  }
}
