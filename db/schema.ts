import {
  bigint,
  index,
  int,
  longtext,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

const primaryId = () => bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey();
const ownerId = (column = "userId") => bigint(column, { mode: "number", unsigned: true }).notNull();
const entityId = (column: string) => bigint(column, { mode: "number", unsigned: true }).notNull();
const optionalEntityId = (column: string) => bigint(column, { mode: "number", unsigned: true });

export const users = mysqlTable("users", {
  id: primaryId(),
  unionId: varchar("unionId", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 255 }),
  email: varchar("email", { length: 320 }),
  avatar: text("avatar"),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull().$onUpdate(() => new Date()),
  lastSignInAt: timestamp("lastSignInAt").defaultNow().notNull(),
});

export const researchProjects = mysqlTable("research_projects", {
  id: primaryId(),
  userId: ownerId(),
  title: varchar("title", { length: 160 }).notNull(),
  genre: varchar("genre", { length: 80 }).notNull(),
  audience: varchar("audience", { length: 160 }).notNull(),
  goal: text("goal").notNull(),
  status: mysqlEnum("status", ["collecting", "analyzing", "brief_ready", "archived"]).default("collecting").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull().$onUpdate(() => new Date()),
}, (t) => ({ ownerIdx: index("research_owner_idx").on(t.userId) }));

export const researchSources = mysqlTable("research_sources", {
  id: primaryId(),
  researchId: entityId("researchId"),
  userId: ownerId(),
  kind: mysqlEnum("kind", ["manual", "file", "url"]).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  author: varchar("author", { length: 160 }),
  platform: varchar("platform", { length: 120 }),
  url: text("url"),
  fileKey: text("fileKey"),
  rawText: longtext("rawText").notNull(),
  rightsNote: text("rightsNote").notNull(),
  permissionStatus: varchar("permissionStatus", { length: 80 }).notNull(),
  status: mysqlEnum("status", ["ready", "analyzing", "analyzed", "failed"]).default("ready").notNull(),
  contentHash: varchar("contentHash", { length: 64 }).notNull(),
  parserVersion: varchar("parserVersion", { length: 40 }).default("v1").notNull(),
  error: text("error"),
  fetchedAt: timestamp("fetchedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({ researchIdx: index("source_research_idx").on(t.researchId), ownerIdx: index("source_owner_idx").on(t.userId), ownerResearchIdIdx: index("source_owner_research_id_idx").on(t.userId, t.researchId, t.id) }));

export const researchFindings = mysqlTable("research_findings", {
  id: primaryId(),
  researchId: entityId("researchId"),
  sourceId: entityId("sourceId"),
  userId: ownerId(),
  type: mysqlEnum("type", ["fact", "inference", "advice"]).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  content: text("content").notNull(),
  evidence: text("evidence").notNull(),
  confidence: varchar("confidence", { length: 40 }).notNull(),
  sampleSize: int("sampleSize").default(1).notNull(),
  reviewStatus: mysqlEnum("reviewStatus", ["pending", "confirmed", "rejected"]).default("pending").notNull(),
  workflowRunId: optionalEntityId("workflowRunId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({ researchIdx: index("finding_research_idx").on(t.researchId), workflowRunIdx: index("finding_workflow_run_idx").on(t.workflowRunId), ownerResearchCreatedIdx: index("finding_owner_research_created_idx").on(t.userId, t.researchId, t.createdAt) }));

export const learningBriefs = mysqlTable("learning_briefs", {
  id: primaryId(),
  researchId: entityId("researchId"),
  userId: ownerId(),
  title: varchar("title", { length: 200 }).notNull(),
  report: longtext("report").notNull(),
  principles: longtext("principles").notNull(),
  avoidances: longtext("avoidances").notNull(),
  status: mysqlEnum("status", ["draft", "confirmed"]).default("confirmed").notNull(),
  workflowRunId: optionalEntityId("workflowRunId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({ researchIdx: index("brief_research_idx").on(t.researchId), workflowRunIdx: index("brief_workflow_run_idx").on(t.workflowRunId), ownerResearchCreatedIdx: index("brief_owner_research_created_idx").on(t.userId, t.researchId, t.createdAt) }));

export const novels = mysqlTable("novels", {
  id: primaryId(),
  userId: ownerId(),
  researchId: optionalEntityId("researchId"),
  learningBriefId: optionalEntityId("learningBriefId"),
  title: varchar("title", { length: 180 }).notNull(),
  genre: varchar("genre", { length: 80 }).notNull(),
  logline: text("logline").notNull(),
  audience: varchar("audience", { length: 180 }).notNull(),
  promise: text("promise").notNull(),
  conflict: text("conflict").notNull(),
  style: text("style").notNull(),
  originalityBoundary: text("originalityBoundary").notNull(),
  status: mysqlEnum("status", ["planning", "writing", "completed", "archived"]).default("planning").notNull(),
  canonVersion: int("canonVersion").default(1).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull().$onUpdate(() => new Date()),
}, (t) => ({ ownerIdx: index("novel_owner_idx").on(t.userId) }));

export const characters = mysqlTable("characters", {
  id: primaryId(),
  novelId: entityId("novelId"),
  userId: ownerId(),
  name: varchar("name", { length: 120 }).notNull(),
  role: varchar("role", { length: 120 }).notNull(),
  goal: text("goal").notNull(),
  fear: text("fear").notNull(),
  secret: text("secret").notNull(),
  personality: text("personality").notNull(),
  appearance: longtext("appearance").notNull(),
  knowledge: longtext("knowledge").notNull(),
  state: longtext("state").notNull(),
  status: mysqlEnum("status", ["candidate", "confirmed"]).default("confirmed").notNull(),
  workflowRunId: optionalEntityId("workflowRunId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({ novelIdx: index("character_novel_idx").on(t.novelId), workflowRunIdx: index("character_workflow_run_idx").on(t.workflowRunId) }));

export const worldRules = mysqlTable("world_rules", {
  id: primaryId(),
  novelId: entityId("novelId"),
  userId: ownerId(),
  title: varchar("title", { length: 180 }).notNull(),
  category: varchar("category", { length: 100 }).notNull(),
  content: text("content").notNull(),
  status: mysqlEnum("status", ["candidate", "confirmed"]).default("confirmed").notNull(),
  workflowRunId: optionalEntityId("workflowRunId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({ novelIdx: index("rule_novel_idx").on(t.novelId), workflowRunIdx: index("rule_workflow_run_idx").on(t.workflowRunId) }));

export const chapters = mysqlTable("chapters", {
  id: primaryId(),
  novelId: entityId("novelId"),
  userId: ownerId(),
  number: int("number").notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  summary: text("summary").notNull(),
  plan: longtext("plan").notNull(),
  content: longtext("content").notNull(),
  pov: varchar("pov", { length: 120 }).notNull(),
  hook: text("hook").notNull(),
  wordTarget: int("wordTarget").default(2500).notNull(),
  status: mysqlEnum("status", ["planned", "draft", "review", "approved"]).default("planned").notNull(),
  reservationRunId: optionalEntityId("reservationRunId"),
  reservationWorkerId: varchar("reservationWorkerId", { length: 64 }),
  reservationFencingToken: bigint("reservationFencingToken", { mode: "number", unsigned: true }),
  reservedChapterVersion: int("reservedChapterVersion"),
  reservationExpiresAt: timestamp("reservationExpiresAt"),
  reservationPreviousStatus: mysqlEnum("reservationPreviousStatus", ["planned", "draft"]),
  version: int("version").default(1).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull().$onUpdate(() => new Date()),
}, (t) => ({ novelNumberUnique: uniqueIndex("chapter_novel_number_unique").on(t.novelId, t.number) }));

export const chapterVersions = mysqlTable("chapter_versions", {
  id: primaryId(),
  chapterId: entityId("chapterId"),
  userId: ownerId(),
  version: int("version").notNull(),
  title: varchar("title", { length: 200 }),
  summary: text("summary"),
  plan: longtext("plan").notNull(),
  content: longtext("content").notNull(),
  pov: varchar("pov", { length: 120 }),
  hook: text("hook"),
  wordTarget: int("wordTarget"),
  chapterStatus: varchar("chapterStatus", { length: 20 }),
  changeNote: varchar("changeNote", { length: 255 }).notNull(),
  workflowRunId: optionalEntityId("workflowRunId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({ chapterIdx: index("version_chapter_idx").on(t.chapterId), chapterVersionUnique: uniqueIndex("chapter_version_unique").on(t.chapterId, t.version), workflowRunIdx: index("version_workflow_run_idx").on(t.workflowRunId), ownerChapterCreatedIdx: index("version_owner_chapter_created_idx").on(t.userId, t.chapterId, t.createdAt) }));

export const draftCandidates = mysqlTable("draft_candidates", {
  id: primaryId(),
  chapterId: entityId("chapterId"),
  userId: ownerId(),
  baseVersion: int("baseVersion").notNull(),
  content: longtext("content").notNull(),
  status: mysqlEnum("status", ["pending", "accepted", "rejected"]).default("pending").notNull(),
  workflowRunId: optionalEntityId("workflowRunId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({ chapterIdx: index("draft_chapter_idx").on(t.chapterId), workflowRunIdx: index("draft_workflow_run_idx").on(t.workflowRunId), ownerChapterCreatedIdx: index("draft_owner_chapter_created_idx").on(t.userId, t.chapterId, t.createdAt) }));

export const canonChanges = mysqlTable("canon_changes", {
  id: primaryId(),
  novelId: entityId("novelId"),
  chapterId: optionalEntityId("chapterId"),
  characterId: optionalEntityId("characterId"),
  userId: ownerId(),
  baseVersion: int("baseVersion"),
  sourceType: mysqlEnum("sourceType", ["chapter_extraction", "author_entry", "author_revision", "migration"]),
  baseCanonVersion: int("baseCanonVersion"),
  validFrom: int("validFrom"),
  targetFactId: optionalEntityId("targetFactId"),
  revisionReason: text("revisionReason"),
  kind: mysqlEnum("kind", ["fact", "character_state", "knowledge", "event", "foreshadowing", "world_rule"]).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  content: text("content").notNull(),
  risk: mysqlEnum("risk", ["low", "medium", "high"]).default("low").notNull(),
  status: mysqlEnum("status", ["pending", "approved", "rejected"]).default("pending").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  reviewedAt: timestamp("reviewedAt"),
  workflowRunId: optionalEntityId("workflowRunId"),
}, (t) => ({ novelIdx: index("change_novel_idx").on(t.novelId), chapterIdx: index("change_chapter_idx").on(t.chapterId), workflowRunIdx: index("change_workflow_run_idx").on(t.workflowRunId), ownerNovelCreatedIdx: index("change_owner_novel_created_idx").on(t.userId, t.novelId, t.createdAt), ownerStatusCreatedIdx: index("change_owner_status_created_idx").on(t.userId, t.status, t.createdAt) }));

export const canonFacts = mysqlTable("canon_facts", {
  id: primaryId(),
  novelId: entityId("novelId"),
  chapterId: optionalEntityId("chapterId"),
  changeId: entityId("changeId"),
  userId: ownerId(),
  kind: varchar("kind", { length: 60 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  content: text("content").notNull(),
  factKey: varchar("factKey", { length: 96 }),
  revision: int("revision"),
  sourceType: mysqlEnum("sourceType", ["chapter_extraction", "author_entry", "author_revision", "migration"]),
  validFrom: int("validFrom"),
  validUntil: int("validUntil"),
  sourceAnchor: varchar("sourceAnchor", { length: 255 }),
  supersedesFactId: optionalEntityId("supersedesFactId"),
  revisionReason: text("revisionReason"),
  recordedAt: timestamp("recordedAt"),
  approvedAt: timestamp("approvedAt"),
  approvedBy: optionalEntityId("approvedBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({ novelIdx: index("fact_novel_idx").on(t.novelId), changeUnique: uniqueIndex("fact_change_unique").on(t.changeId), factRevisionUnique: uniqueIndex("fact_revision_unique").on(t.novelId, t.factKey, t.revision), supersedesIdx: index("fact_supersedes_idx").on(t.supersedesFactId), ownerNovelCreatedIdx: index("fact_owner_novel_created_idx").on(t.userId, t.novelId, t.createdAt) }));

export const foreshadowings = mysqlTable("foreshadowings", {
  id: primaryId(),
  novelId: entityId("novelId"),
  userId: ownerId(),
  sourceChapterId: optionalEntityId("sourceChapterId"),
  targetChapterNumber: int("targetChapterNumber"),
  payoffChapterId: optionalEntityId("payoffChapterId"),
  title: varchar("title", { length: 200 }).notNull(),
  description: text("description").notNull(),
  payoffCondition: text("payoffCondition").notNull(),
  payoffNote: text("payoffNote").notNull(),
  status: mysqlEnum("status", ["planted", "developing", "reinforced", "ready", "paid_off", "abandoned"]).default("planted").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull().$onUpdate(() => new Date()),
}, (t) => ({
  novelIdx: index("foreshadowing_novel_idx").on(t.novelId),
  ownerNovelCreatedIdx: index("foreshadow_owner_novel_created_idx").on(t.userId, t.novelId, t.createdAt),
  sourceIdx: index("foreshadowing_source_idx").on(t.sourceChapterId),
  payoffIdx: index("foreshadowing_payoff_idx").on(t.payoffChapterId),
}));

// Explicit author-confirmed relation between the legacy managed record and a Canon logical thread.
// History is retained by appending a new row after revocation; no source row is migrated or merged.
export const foreshadowingLinks = mysqlTable("foreshadowing_links", {
  id: primaryId(),
  novelId: entityId("novelId"),
  userId: ownerId(),
  legacyForeshadowingId: entityId("legacyForeshadowingId"),
  canonFactId: entityId("canonFactId"),
  canonFactKey: varchar("canonFactKey", { length: 96 }).notNull(),
  status: mysqlEnum("status", ["active", "revoked"]).default("active").notNull(),
  reason: text("reason").notNull(),
  linkedAt: timestamp("linkedAt").defaultNow().notNull(),
  linkedBy: entityId("linkedBy"),
  revokedAt: timestamp("revokedAt"),
  revokedBy: optionalEntityId("revokedBy"),
}, (t) => ({
  ownerNovelStatusIdx: index("foreshadow_link_owner_novel_status_idx").on(t.userId, t.novelId, t.status),
  legacyIdx: index("foreshadow_link_legacy_idx").on(t.novelId, t.legacyForeshadowingId, t.status),
  canonKeyIdx: index("foreshadow_link_canon_key_idx").on(t.novelId, t.canonFactKey, t.status),
  canonFactIdx: index("foreshadow_link_canon_fact_idx").on(t.canonFactId),
}));

// Canon payoff history is append-only. Approval and supersession are explicit;
// Retcon of the underlying fact does not mutate or implicitly retract an event.
export const canonForeshadowingEvents = mysqlTable("canon_foreshadowing_events", {
  id: primaryId(),
  novelId: entityId("novelId"),
  userId: ownerId(),
  canonFactKey: varchar("canonFactKey", { length: 96 }).notNull(),
  canonFactId: entityId("canonFactId"),
  eventType: mysqlEnum("eventType", ["payoff_recorded", "payoff_retracted", "abandoned"]).notNull(),
  chapterId: optionalEntityId("chapterId"),
  chapterNumberSnapshot: int("chapterNumberSnapshot"),
  note: text("note").notNull(),
  supersedesEventId: optionalEntityId("supersedesEventId"),
  status: mysqlEnum("status", ["pending", "approved", "rejected"]).default("pending").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  createdBy: entityId("createdBy"),
  reviewedAt: timestamp("reviewedAt"),
  reviewedBy: optionalEntityId("reviewedBy"),
}, (t) => ({
  ownerNovelKeyIdx: index("canon_foreshadow_event_owner_key_idx").on(t.userId, t.novelId, t.canonFactKey),
  factIdx: index("canon_foreshadow_event_fact_idx").on(t.canonFactId),
  supersedesIdx: index("canon_foreshadow_event_supersedes_idx").on(t.supersedesEventId),
  statusIdx: index("canon_foreshadow_event_status_idx").on(t.novelId, t.status),
}));

export const plotEvents = mysqlTable("plot_events", {
  id: primaryId(),
  novelId: entityId("novelId"),
  chapterId: optionalEntityId("chapterId"),
  userId: ownerId(),
  workflowRunId: optionalEntityId("workflowRunId"),
  title: varchar("title", { length: 200 }).notNull(),
  storyTime: varchar("storyTime", { length: 160 }).notNull(),
  cause: text("cause").notNull(),
  outcome: text("outcome").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({ novelIdx: index("event_novel_idx").on(t.novelId), workflowRunIdx: index("event_workflow_run_idx").on(t.workflowRunId), ownerNovelIdIdx: index("event_owner_novel_id_idx").on(t.userId, t.novelId, t.id) }));

export const visualAssets = mysqlTable("visual_assets", {
  id: primaryId(),
  novelId: entityId("novelId"),
  chapterId: optionalEntityId("chapterId"),
  characterId: optionalEntityId("characterId"),
  userId: ownerId(),
  kind: mysqlEnum("kind", ["character", "location", "scene", "prop"]).notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  description: longtext("description").notNull(),
  appearanceVersion: varchar("appearanceVersion", { length: 120 }).notNull(),
  outfit: text("outfit").notNull(),
  composition: text("composition").notNull(),
  lighting: text("lighting").notNull(),
  prompt: longtext("prompt").notNull(),
  negativePrompt: longtext("negativePrompt").notNull(),
  fileKey: text("fileKey"),
  status: mysqlEnum("status", ["brief", "ready", "approved"]).default("brief").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull().$onUpdate(() => new Date()),
}, (t) => ({ novelIdx: index("visual_novel_idx").on(t.novelId), ownerNovelUpdatedIdx: index("visual_owner_novel_updated_idx").on(t.userId, t.novelId, t.updatedAt) }));

export const workflowRuns = mysqlTable("workflow_runs", {
  id: primaryId(),
  userId: ownerId(),
  researchId: optionalEntityId("researchId"),
  novelId: optionalEntityId("novelId"),
  type: varchar("type", { length: 80 }).notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  status: mysqlEnum("status", ["queued", "running", "waiting_approval", "succeeded", "failed", "canceled"]).notNull(),
  currentStep: varchar("currentStep", { length: 160 }).notNull(),
  progress: int("progress").default(0).notNull(),
  summary: text("summary").notNull(),
  error: text("error"),
  workerId: varchar("workerId", { length: 64 }),
  fencingToken: bigint("fencingToken", { mode: "number", unsigned: true }).default(0).notNull(),
  heartbeatAt: timestamp("heartbeatAt"),
  leaseExpiresAt: timestamp("leaseExpiresAt"),
  attempt: int("attempt").default(1).notNull(),
  maxAttempts: int("maxAttempts").default(3).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull().$onUpdate(() => new Date()),
}, (t) => ({
  ownerIdx: index("run_owner_idx").on(t.userId),
  ownerCreatedIdx: index("run_owner_created_idx").on(t.userId, t.createdAt),
  leaseIdx: index("run_lease_idx").on(t.status, t.leaseExpiresAt),
}));

export const storedFiles = mysqlTable("stored_files", {
  id: primaryId(),
  key: varchar("key", { length: 768 }).notNull().unique(),
  ownerId: ownerId("ownerId"),
  name: varchar("name", { length: 255 }).notNull(),
  size: int("size").notNull(),
  contentType: varchar("contentType", { length: 160 }).notNull(),
  purpose: varchar("purpose", { length: 80 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({ ownerIdx: index("file_owner_idx").on(t.ownerId) }));

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Novel = typeof novels.$inferSelect;
export type Chapter = typeof chapters.$inferSelect;
