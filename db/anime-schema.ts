import { index, int, longtext, mysqlEnum, mysqlTable, text, timestamp, uniqueIndex, varchar, bigint } from "drizzle-orm/mysql-core";

const id = () => bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey();
const ownerId = () => bigint("userId", { mode: "number", unsigned: true }).notNull();
const refId = (name: string) => bigint(name, { mode: "number", unsigned: true }).notNull();

export const animeProjects = mysqlTable("anime_projects", {
  id: id(),
  userId: ownerId(),
  title: varchar("title", { length: 180 }).notNull(),
  description: text("description").notNull(),
  aspectRatio: varchar("aspectRatio", { length: 16 }).default("16:9").notNull(),
  frameRate: int("frameRate").default(24).notNull(),
  language: varchar("language", { length: 32 }).default("zh-CN").notNull(),
  targetDurationSeconds: int("targetDurationSeconds").default(60).notNull(),
  visualStyle: longtext("visualStyle").notNull(),
  status: mysqlEnum("status", ["draft", "sources_imported", "sources_analyzed", "bible_review", "script_review", "storyboard_review", "asset_preparation", "shot_package_review", "exported", "archived"]).default("draft").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull().$onUpdate(() => new Date()),
}, (t) => ({ ownerCreatedIdx: index("anime_project_owner_created_idx").on(t.userId, t.createdAt) }));

export const animeSources = mysqlTable("anime_sources", {
  id: id(),
  projectId: refId("projectId"),
  userId: ownerId(),
  kind: mysqlEnum("kind", ["comic_image", "comic_pdf", "comic_archive", "video"]).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  fileKey: varchar("fileKey", { length: 768 }).notNull(),
  contentType: varchar("contentType", { length: 160 }).notNull(),
  sizeBytes: bigint("sizeBytes", { mode: "number", unsigned: true }).notNull(),
  contentHash: varchar("contentHash", { length: 64 }),
  rightsStatus: mysqlEnum("rightsStatus", ["unknown", "self_owned", "licensed", "permission_pending", "restricted"]).default("unknown").notNull(),
  rightsNote: text("rightsNote").notNull(),
  status: mysqlEnum("status", ["uploaded", "validating", "normalizing", "ready_for_analysis", "analyzing", "analyzed", "failed"]).default("uploaded").notNull(),
  error: text("error"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({ projectIdx: index("anime_source_project_idx").on(t.userId, t.projectId, t.id), fileKeyUnique: uniqueIndex("anime_source_file_key_unique").on(t.fileKey) }));

export const comicPages = mysqlTable("comic_pages", {
  id: id(),
  projectId: refId("projectId"),
  sourceId: refId("sourceId"),
  userId: ownerId(),
  pageNumber: int("pageNumber").notNull(),
  fileKey: varchar("fileKey", { length: 768 }).notNull(),
  width: int("width"),
  height: int("height"),
  parseStatus: mysqlEnum("parseStatus", ["pending", "processing", "ready", "failed"]).default("pending").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({ sourcePageUnique: uniqueIndex("comic_page_source_number_unique").on(t.sourceId, t.pageNumber), ownerProjectIdx: index("comic_page_owner_project_idx").on(t.userId, t.projectId) }));

export const comicPanels = mysqlTable("comic_panels", {
  id: id(),
  projectId: refId("projectId"),
  pageId: refId("pageId"),
  userId: ownerId(),
  panelNumber: int("panelNumber").notNull(),
  readingOrder: int("readingOrder").notNull(),
  boundsJson: text("boundsJson").notNull(),
  dialogue: longtext("dialogue").notNull(),
  description: longtext("description").notNull(),
  reviewStatus: mysqlEnum("reviewStatus", ["candidate", "confirmed", "rejected"]).default("candidate").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({ pagePanelUnique: uniqueIndex("comic_panel_page_number_unique").on(t.pageId, t.panelNumber), ownerProjectIdx: index("comic_panel_owner_project_idx").on(t.userId, t.projectId) }));

export const animeCharacters = mysqlTable("anime_characters", {
  id: id(),
  projectId: refId("projectId"),
  userId: ownerId(),
  name: varchar("name", { length: 120 }).notNull(),
  identityDescription: longtext("identityDescription").notNull(),
  appearanceAnchors: longtext("appearanceAnchors").notNull(),
  relationships: longtext("relationships").notNull(),
  reviewStatus: mysqlEnum("reviewStatus", ["candidate", "confirmed", "rejected"]).default("candidate").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull().$onUpdate(() => new Date()),
}, (t) => ({ ownerProjectIdx: index("anime_character_owner_project_idx").on(t.userId, t.projectId) }));

export const videoSegments = mysqlTable("video_segments", {
  id: id(),
  projectId: refId("projectId"),
  sourceId: refId("sourceId"),
  userId: ownerId(),
  startMs: int("startMs").notNull(),
  endMs: int("endMs").notNull(),
  description: longtext("description").notNull(),
  analysisJson: longtext("analysisJson").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({ sourceTimeIdx: index("video_segment_source_time_idx").on(t.sourceId, t.startMs), ownerProjectIdx: index("video_segment_owner_project_idx").on(t.userId, t.projectId) }));

export const animeShots = mysqlTable("anime_shots", {
  id: id(),
  projectId: refId("projectId"),
  userId: ownerId(),
  sceneNumber: int("sceneNumber").notNull(),
  shotNumber: int("shotNumber").notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  durationMs: int("durationMs").notNull(),
  framing: varchar("framing", { length: 80 }).notNull(),
  cameraMovement: varchar("cameraMovement", { length: 160 }).notNull(),
  actionDescription: longtext("actionDescription").notNull(),
  prompt: longtext("prompt").notNull(),
  negativePrompt: longtext("negativePrompt").notNull(),
  status: mysqlEnum("status", ["draft", "planned", "assets_bound", "keyframe_brief_ready", "prompt_ready", "qc_review", "approved", "exported"]).default("draft").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull().$onUpdate(() => new Date()),
}, (t) => ({ projectShotUnique: uniqueIndex("anime_shot_project_scene_number_unique").on(t.projectId, t.sceneNumber, t.shotNumber), ownerProjectIdx: index("anime_shot_owner_project_idx").on(t.userId, t.projectId) }));
