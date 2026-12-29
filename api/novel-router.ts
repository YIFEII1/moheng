import { and, asc, desc, eq, gt, inArray, isNotNull } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createRouter, authedQuery } from "./middleware";
import { getDb } from "./queries/connection";
import {
  canonChanges,
  chapters,
  chapterVersions,
  characters,
  draftCandidates,
  foreshadowings,
  learningBriefs,
  novels,
  plotEvents,
  researchFindings,
  visualAssets,
  workflowRuns,
  worldRules,
} from "../db/schema";
import {
  failRun,
  ownNovel,
  ownResearch,
  startOwnedRun,
  stopRunHeartbeat,
} from "./studio-helpers";
import { structured } from "./ai/provider";
import { buildForeshadowingProjection, buildNovelContext, contextText } from "./novel-context";
import { canTransitionForeshadowing, isChapterAfter } from "./foreshadowing";
import {
  approvalBlockReason,
  chapterBlueprintSchema,
  storyFoundationSchema,
} from "./blueprint-contract";

const characterInput = z.object({
  novelId: z.number().int().positive(),
  id: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(120),
  role: z.string().trim().min(1).max(120),
  goal: z.string().default(""),
  fear: z.string().default(""),
  secret: z.string().default(""),
  personality: z.string().default(""),
  appearance: z.string().default(""),
  knowledge: z.string().default(""),
  state: z.string().default(""),
  status: z.enum(["candidate", "confirmed"]).default("confirmed"),
});

export const novelRouter = createRouter({
  list: authedQuery.query(async ({ ctx }) => {
    const [rows, chapterRows] = await Promise.all([
      getDb()
        .select()
        .from(novels)
        .where(eq(novels.userId, ctx.user.id))
        .orderBy(desc(novels.updatedAt)),
      getDb().select().from(chapters).where(eq(chapters.userId, ctx.user.id)),
    ]);
    return rows.map(novel => ({
      ...novel,
      chapterCount: chapterRows.filter(c => c.novelId === novel.id).length,
      approvedCount: chapterRows.filter(
        c => c.novelId === novel.id && c.status === "approved"
      ).length,
    }));
  }),

  detail: authedQuery
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const context = await buildNovelContext(input.id, ctx.user.id);
      const chapterIds = context.chapters.map(chapter => chapter.id);
      const [versions, drafts, changes, events, visuals, foreshadowingRows] = await Promise.all([
        chapterIds.length
          ? getDb()
              .select()
              .from(chapterVersions)
              .where(
                and(
                  eq(chapterVersions.userId, ctx.user.id),
                  inArray(chapterVersions.chapterId, chapterIds)
                )
              )
              .orderBy(desc(chapterVersions.createdAt))
          : Promise.resolve([]),
        chapterIds.length
          ? getDb()
              .select()
              .from(draftCandidates)
              .where(
                and(
                  eq(draftCandidates.userId, ctx.user.id),
                  inArray(draftCandidates.chapterId, chapterIds)
                )
              )
              .orderBy(desc(draftCandidates.createdAt))
          : Promise.resolve([]),
        getDb()
          .select()
          .from(canonChanges)
          .where(
            and(
              eq(canonChanges.novelId, input.id),
              eq(canonChanges.userId, ctx.user.id)
            )
          )
          .orderBy(desc(canonChanges.createdAt)),
        getDb()
          .select()
          .from(plotEvents)
          .where(
            and(
              eq(plotEvents.novelId, input.id),
              eq(plotEvents.userId, ctx.user.id)
            )
          )
          .orderBy(asc(plotEvents.id)),
        getDb()
          .select()
          .from(visualAssets)
          .where(
            and(
              eq(visualAssets.novelId, input.id),
              eq(visualAssets.userId, ctx.user.id)
            )
          )
          .orderBy(desc(visualAssets.updatedAt)),
        getDb()
          .select()
          .from(foreshadowings)
          .where(
            and(
              eq(foreshadowings.novelId, input.id),
              eq(foreshadowings.userId, ctx.user.id)
            )
          )
          .orderBy(asc(foreshadowings.createdAt), asc(foreshadowings.id)),
      ]);
      return {
        ...context,
        versions,
        drafts,
        changes,
        events,
        visuals,
        foreshadowings: foreshadowingRows,
        // The management page includes terminal legacy records; chapter/model
        // context continues to receive active threads only.
        foreshadowingProjection: buildForeshadowingProjection(
          foreshadowingRows,
          context.canonProjection.facts,
          context.chapters,
          undefined,
          Number.MAX_SAFE_INTEGER,
          true,
        ),
      };
    }),

  createFullProject: authedQuery
    .input(
      z.object({
        learningBriefId: z.number().int().positive(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const existing = await getDb().query.novels.findFirst({
        where: and(
          eq(novels.learningBriefId, input.learningBriefId),
          eq(novels.userId, ctx.user.id)
        ),
        orderBy: desc(novels.id),
      });
      if (existing) {
        const [context, events] = await Promise.all([
          buildNovelContext(existing.id, ctx.user.id),
          getDb()
            .select({ id: plotEvents.id })
            .from(plotEvents)
            .where(
              and(
                eq(plotEvents.novelId, existing.id),
                eq(plotEvents.userId, ctx.user.id)
              )
            ),
        ]);
        const authorEventCount = context.canonProjection.facts.filter((fact) =>
          fact.kind === "event" &&
          (fact.sourceType === "author_entry" || fact.sourceType === "author_revision")
        ).length;
        return {
          id: existing.id,
          existing: true,
          characterCount: context.people.length,
          ruleCount: context.rules.length,
          chapterCount: context.chapters.length,
          eventCount: events.length + authorEventCount,
        };
      }
      const brief = await getDb().query.learningBriefs.findFirst({
        where: and(
          eq(learningBriefs.id, input.learningBriefId),
          eq(learningBriefs.userId, ctx.user.id)
        ),
      });
      if (!brief)
        throw new TRPCError({ code: "NOT_FOUND", message: "研究简报不存在" });
      const project = await ownResearch(brief.researchId, ctx.user.id);
      const { id: runId, workerId, fencingToken } = await startOwnedRun({
        userId: ctx.user.id,
        researchId: project.id,
        type: "full_story_blueprint",
        title: `完整建档《${project.title}》`,
        step: "生成总档、人物与马甲、世界规则和剧情事件",
      });
      try {
        const result = await structured(
          "你是长篇小说总策划与设定档案员。根据研究候选生成可直接供作者审批的原创基础档案，不留“待补充”，不要只给建议。本阶段不生成章节。所有人物、规则与剧情彼此一致；所有输出仍是候选，不是正史。人物要有可行动目标、创伤或恐惧、内在需求、错误信念、秘密、知识边界和可复用外貌锚点。世界规则必须有能力或资源的代价、限制及至少三项社会影响。若创意含马甲、分身或多重身份，必须为主要马甲分别建档，role 以“马甲·领域”命名；state 写明公开身份、事业资源与曝光风险，knowledge 写明谁知道本体关系，secret 写明身份隔离信息。没有马甲创意时不得硬加。不得复制现有作品专名、表达、独特设定或桥段组合。",
          `请把以下研究候选发展成完整小说基础档案。控制输出密度：人物每项通常 60—160 字；世界规则每条 120—220 字；事件每条 80—160 字。生成 5—8 份人物或马甲档案、6—8 条世界规则和 6—10 个因果事件。事件要覆盖开局、升级、代价结算与下一阶段钩子，供下一阶段生成章节合同。\n\n研究主题：${project.title}\n研究目标：${project.goal}\n题材研判：${project.genre}\n目标读者：${project.audience}\n研究报告：\n${brief.report}\n可采用原则：\n${brief.principles}\n禁区：\n${brief.avoidances}`,
          storyFoundationSchema
        );
        const names = result.characters.map(character => character.name);
        if (new Set(names).size !== names.length)
          throw new Error(
            "生成档案中的人物或马甲名称重复，为避免身份混淆，本次未入库"
          );
        const novelId = await getDb().transaction(async tx => {
          const [ownedRun] = await tx.select().from(workflowRuns).where(and(
            eq(workflowRuns.id, runId),
            eq(workflowRuns.status, "running"),
            eq(workflowRuns.workerId, workerId),
              eq(workflowRuns.fencingToken, fencingToken),
              gt(workflowRuns.leaseExpiresAt, new Date())
          )).for("update");
          if (!ownedRun) throw new TRPCError({ code: "CONFLICT", message: "完整建档任务执行权已失效，档案未提交" });
          const [novel] = await tx
            .insert(novels)
            .values({
              userId: ctx.user.id,
              researchId: project.id,
              learningBriefId: brief.id,
              title: result.title,
              genre: result.genre,
              audience: result.audience,
              logline: result.logline,
              promise: result.promise,
              conflict: result.conflict,
              style: result.style,
              originalityBoundary: result.originalityBoundary,
              status: "planning",
            })
            .$returningId();
          await tx.insert(characters).values(
            result.characters.map(character => ({
              ...character,
              novelId: novel.id,
              userId: ctx.user.id,
              workflowRunId: runId,
              status: "candidate" as const,
            }))
          );
          await tx.insert(worldRules).values(
            result.worldRules.map(rule => ({
              ...rule,
              novelId: novel.id,
              userId: ctx.user.id,
              workflowRunId: runId,
              status: "candidate" as const,
            }))
          );
          await tx.insert(plotEvents).values(
            result.plotEvents.map(event => ({
              ...event,
              novelId: novel.id,
              chapterId: null,
              userId: ctx.user.id,
              workflowRunId: runId,
            }))
          );
          await tx.update(workflowRuns).set({
            novelId,
            title: `完整建档《${result.title}》`,
            status: "waiting_approval",
            currentStep: "等待作者审批基础档案",
            progress: 100,
            summary: `基础候选档案已保存：${result.characters.length} 份人物/马甲、${result.worldRules.length} 条规则、${result.plotEvents.length} 个事件；可继续生成首批章节合同`,
            workerId: null,
            leaseExpiresAt: null,
          }).where(and(eq(workflowRuns.id, runId),eq(workflowRuns.status, "running"),eq(workflowRuns.workerId, workerId),
              eq(workflowRuns.fencingToken, fencingToken),
          ));
          return novel.id;
        });
        stopRunHeartbeat(runId, workerId, fencingToken);
        return {
          id: novelId,
          existing: false,
          characterCount: result.characters.length,
          ruleCount: result.worldRules.length,
          chapterCount: 0,
          eventCount: result.plotEvents.length,
        };
      } catch (error) {
        const message = await failRun(runId, error, workerId, fencingToken);
        if (error instanceof TRPCError) throw error;
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message });
      }
    }),

  completeFullProject: authedQuery
    .input(z.object({ novelId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const context = await buildNovelContext(input.novelId, ctx.user.id);
      const confirmedPeople = context.people.filter((person) => person.status === "confirmed");
      const confirmedRules = context.rules.filter((rule) =>
        rule.status === "confirmed" && rule.category !== "正史补充"
      );
      const authorEvents = context.canonProjection.facts
        .filter((fact) =>
          fact.kind === "event" &&
          (fact.sourceType === "author_entry" || fact.sourceType === "author_revision")
        )
        .map((fact) => ({
          source: "author_canon",
          storyChapter: fact.validFrom,
          title: fact.title,
          cause: "作者维护的正式事件",
          outcome: fact.content,
          revision: fact.revision,
          revisionReason: fact.revisionReason,
        }));
      if (context.chapters.length) {
        if (context.chapters.every(chapter => chapter.plan.trim())) {
          const events = await getDb()
            .select({ id: plotEvents.id })
            .from(plotEvents)
            .where(
              and(
                eq(plotEvents.novelId, input.novelId),
                eq(plotEvents.userId, ctx.user.id)
              )
            );
          return {
            id: input.novelId,
            existing: true,
            characterCount: confirmedPeople.length,
            ruleCount: confirmedRules.length,
            chapterCount: context.chapters.length,
            eventCount: events.length + authorEvents.length,
          };
        }
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "已有章节但合同不完整，请先检查现有章节，避免重复创建",
        });
      }
      const events = await getDb()
        .select()
        .from(plotEvents)
        .where(
          and(
            eq(plotEvents.novelId, input.novelId),
            eq(plotEvents.userId, ctx.user.id)
          )
        )
        .orderBy(asc(plotEvents.id));
      const eventTimeline = [
        ...events,
        ...authorEvents,
      ];
      if (
        context.people.some((person) => person.status !== "confirmed") ||
        context.rules.some((rule) => rule.status !== "confirmed")
      ) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "人物或世界规则仍有待审批候选，请先完成基础档案审批，再生成章节合同",
        });
      }
      if (!confirmedPeople.length || !confirmedRules.length || !eventTimeline.length) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "基础档案不完整，请从研究详情页恢复完整建档",
        });
      }
      const authorCanonFacts = context.canonProjection.facts.filter((fact) =>
        fact.sourceType === "author_entry" || fact.sourceType === "author_revision"
      );
      const authorCharacterStates = authorCanonFacts
        .filter((fact) => fact.kind === "character_state")
        .map((fact) => ({
          characterId: fact.characterId,
          storyChapter: fact.validFrom,
          title: fact.title,
          content: fact.content,
          revision: fact.revision,
        }));
      const authorKnowledge = authorCanonFacts
        .filter((fact) => fact.kind === "knowledge")
        .map((fact) => ({
          characterId: fact.characterId,
          storyChapter: fact.validFrom,
          title: fact.title,
          content: fact.content,
          revision: fact.revision,
        }));
      const authorWorldRules = authorCanonFacts
        .filter((fact) => fact.kind === "world_rule")
        .map((fact) => ({
          storyChapter: fact.validFrom,
          title: fact.title,
          content: fact.content,
          revision: fact.revision,
        }));
      const authorForeshadowings = authorCanonFacts
        .filter((fact) => fact.kind === "foreshadowing")
        .map((fact) => ({
          storyChapter: fact.validFrom,
          title: fact.title,
          description: fact.content,
          revision: fact.revision,
        }));
      const { id: runId, workerId, fencingToken } = await startOwnedRun({
        userId: ctx.user.id,
        researchId: context.novel.researchId ?? undefined,
        novelId: context.novel.id,
        type: "chapter_blueprint",
        title: `首批章节合同《${context.novel.title}》`,
        step: "根据已保存基础档案生成六章完整合同",
      });
      try {
        const result = await structured(
          "你是长篇小说开篇主编。只生成六章章节规划，不写正文，不修改已有总档、人物、马甲、世界规则或事件。每章 plan 必须依次包含【场景节拍】【情绪弧线】【尝试—失败—选择—代价】【伏笔种植或回收】【POV禁止信息】，各章不能重复同一种胜利流程。六章形成连续升级的开篇小弧线，并在末章留下推动下一弧线的钩子。尊重马甲公开身份、知识边界与曝光风险；不得复制现有作品专名、表达、独特设定或桥段组合。",
          `请基于以下已保存候选生成恰好六章完整合同。每章摘要 80—160 字，plan 260—450 字，hook 30—100 字，POV 不超过 120 字，目标字数 1800—5000。保持事件因果与身份知识边界，不得引入需要作者另行补表的关键设定。\n\n${JSON.stringify({ 创作总档: context.novel, 研究原则: context.brief ? { principles: context.brief.principles, avoidances: context.brief.avoidances } : null, 人物与马甲: confirmedPeople, 世界基础规则: confirmedRules, 作者维护的人物状态正史: authorCharacterStates, 作者维护的角色知识正史: authorKnowledge, 作者维护的世界规则时间线: authorWorldRules, 作者维护的正史伏笔: authorForeshadowings, 传统伏笔生命周期: context.foreshadowings, 剧情事件: eventTimeline }, null, 2)}`,
          chapterBlueprintSchema
        );
        await getDb().transaction(async tx => {
          const [ownedRun] = await tx.select().from(workflowRuns).where(and(
            eq(workflowRuns.id, runId), eq(workflowRuns.status, "running"), eq(workflowRuns.workerId, workerId),
              eq(workflowRuns.fencingToken, fencingToken),
              gt(workflowRuns.leaseExpiresAt, new Date())
          )).for("update");
          if (!ownedRun) throw new TRPCError({ code: "CONFLICT", message: "章节合同任务执行权已失效，章节未创建" });
          const current = await tx
            .select({ id: chapters.id })
            .from(chapters)
            .where(
              and(
                eq(chapters.novelId, input.novelId),
                eq(chapters.userId, ctx.user.id)
              )
            );
          if (current.length)
            throw new Error("章节已在另一任务中创建，本次未重复入库");
          for (const [index, chapter] of result.chapters.entries()) {
            const [createdChapter] = await tx
              .insert(chapters)
              .values({
                novelId: input.novelId,
                userId: ctx.user.id,
                number: index + 1,
                title: chapter.title,
                summary: chapter.summary,
                plan: chapter.plan,
                content: "",
                pov: chapter.pov,
                hook: chapter.hook,
                wordTarget: chapter.wordTarget,
                status: "planned",
              })
              .$returningId();
            await tx.insert(chapterVersions).values({
              chapterId: createdChapter.id,
              userId: ctx.user.id,
              version: 1,
              content: "",
              plan: chapter.plan,
              changeNote: "AI 完整章节规划候选，等待总审批",
              workflowRunId: runId,
            });
          }
          await tx.update(workflowRuns).set({
            status: "waiting_approval",
            currentStep: "等待作者总审批章节合同",
            progress: 100,
            summary: "六章完整合同已保存，整套候选档案等待作者总审批",
            workerId: null,
            leaseExpiresAt: null,
          }).where(and(eq(workflowRuns.id, runId),eq(workflowRuns.status, "running"),eq(workflowRuns.workerId, workerId),
              eq(workflowRuns.fencingToken, fencingToken),
          ));
        });
        stopRunHeartbeat(runId, workerId, fencingToken);
        return {
          id: input.novelId,
          existing: false,
          characterCount: context.people.length,
          ruleCount: context.rules.length,
          chapterCount: result.chapters.length,
          eventCount: eventTimeline.length,
        };
      } catch (error) {
        const message = await failRun(runId, error, workerId, fencingToken);
        if (error instanceof TRPCError) throw error;
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message });
      }
    }),

  approveBlueprint: authedQuery
    .input(
      z.object({
        novelId: z.number().int().positive(),
        expectedUpdatedAt: z.date(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const result = await getDb().transaction(async tx => {
        // Serialize approval against edits to the novel and its blueprint rows.
        const [novel] = await tx
          .select()
          .from(novels)
          .where(and(
            eq(novels.id, input.novelId),
            eq(novels.userId, ctx.user.id)
          ))
          .for("update");
        if (!novel)
          throw new TRPCError({ code: "NOT_FOUND", message: "小说项目不存在或无权访问" });
        if (novel.updatedAt.getTime() !== input.expectedUpdatedAt.getTime())
          throw new TRPCError({
            code: "CONFLICT",
            message: "创作定位已被其他操作修改，请刷新项目后重新确认审批",
          });

        const people = await tx
          .select({ id: characters.id, status: characters.status })
          .from(characters)
          .where(and(
            eq(characters.novelId, novel.id),
            eq(characters.userId, ctx.user.id)
          ))
          .for("update");
        const rules = await tx
          .select({ id: worldRules.id, status: worldRules.status })
          .from(worldRules)
          .where(and(
            eq(worldRules.novelId, novel.id),
            eq(worldRules.userId, ctx.user.id)
          ))
          .for("update");
        const chapterRows = await tx
          .select({ id: chapters.id, plan: chapters.plan })
          .from(chapters)
          .where(and(
            eq(chapters.novelId, novel.id),
            eq(chapters.userId, ctx.user.id)
          ))
          .for("update");

        const [brief] = novel.learningBriefId
          ? await tx
              .select({ id: learningBriefs.id, status: learningBriefs.status, workflowRunId: learningBriefs.workflowRunId })
              .from(learningBriefs)
              .where(and(
                eq(learningBriefs.id, novel.learningBriefId),
                eq(learningBriefs.userId, ctx.user.id)
              ))
              .for("update")
          : [];

        const hasUnapprovedArchives =
          novel.status === "planning" ||
          brief?.status === "draft" ||
          people.some(person => person.status === "candidate") ||
          rules.some(rule => rule.status === "candidate");
        if (!hasUnapprovedArchives)
          return { ok: true, alreadyApproved: true };

        const blocked = approvalBlockReason({
          characterCount: people.length,
          ruleCount: rules.length,
          chapterCount: chapterRows.length,
          chaptersWithPlan: chapterRows.filter(chapter => chapter.plan.trim()).length,
        });
        if (blocked)
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: blocked });

        await tx
          .update(characters)
          .set({ status: "confirmed" })
          .where(and(
            eq(characters.novelId, novel.id),
            eq(characters.userId, ctx.user.id),
            eq(characters.status, "candidate")
          ));
        await tx
          .update(worldRules)
          .set({ status: "confirmed" })
          .where(and(
            eq(worldRules.novelId, novel.id),
            eq(worldRules.userId, ctx.user.id),
            eq(worldRules.status, "candidate")
          ));
        if (novel.learningBriefId)
          await tx
            .update(learningBriefs)
            .set({ status: "confirmed" })
            .where(and(
              eq(learningBriefs.id, novel.learningBriefId),
              eq(learningBriefs.userId, ctx.user.id),
              eq(learningBriefs.status, "draft")
            ));
        await tx
          .update(novels)
          .set({ status: "writing" })
          .where(and(
            eq(novels.id, novel.id),
            eq(novels.userId, ctx.user.id),
            eq(novels.status, "planning")
          ));
        const chapterIds = chapterRows.map(chapter => chapter.id);
        const ownedArtifactRuns = await tx.select({ workflowRunId: characters.workflowRunId })
          .from(characters)
          .where(and(eq(characters.novelId, novel.id), eq(characters.userId, ctx.user.id), isNotNull(characters.workflowRunId)));
        const ownedRuleRuns = await tx.select({ workflowRunId: worldRules.workflowRunId })
          .from(worldRules)
          .where(and(eq(worldRules.novelId, novel.id), eq(worldRules.userId, ctx.user.id), isNotNull(worldRules.workflowRunId)));
        const ownedVersionRuns = chapterIds.length
          ? await tx.select({ workflowRunId: chapterVersions.workflowRunId })
              .from(chapterVersions)
              .where(and(inArray(chapterVersions.chapterId, chapterIds), isNotNull(chapterVersions.workflowRunId)))
          : [];
        const artifactRunIds = [...new Set([
          ...ownedArtifactRuns.map(row => row.workflowRunId),
          ...ownedRuleRuns.map(row => row.workflowRunId),
          ...ownedVersionRuns.map(row => row.workflowRunId),
          ...(brief?.workflowRunId !== null && brief?.workflowRunId !== undefined ? [brief.workflowRunId] : []),
        ].filter((id): id is number => id !== null))];

        // Only findings produced by the exact brief attached to this novel
        // are part of this blueprint approval. Other runs in the same research
        // project may still contain independent, unreviewed candidates.
        const sourceBriefRunId = brief?.workflowRunId ?? null;
        const lockRunIds = [...new Set([
          ...artifactRunIds,
          ...(sourceBriefRunId !== null ? [sourceBriefRunId] : []),
        ])].sort((left, right) => left - right);
        if (lockRunIds.length) {
          // Lock workflow rows before touching research findings. reviewFinding uses
          // the same run -> finding lock order, preventing concurrent approval deadlocks.
          const lockedRuns = await tx.select({ id: workflowRuns.id })
            .from(workflowRuns)
            .where(and(
              inArray(workflowRuns.id, lockRunIds),
              eq(workflowRuns.userId, ctx.user.id)
            ))
            .orderBy(asc(workflowRuns.id))
            .for("update");
          if (lockedRuns.length !== lockRunIds.length)
            throw new TRPCError({
              code: "CONFLICT",
              message: "蓝图产物关联的工作流不存在或不属于当前用户，拒绝完成审批",
            });
        }

        if (sourceBriefRunId !== null && novel.researchId !== null) {
          await tx.update(researchFindings).set({ reviewStatus: "confirmed" })
            .where(and(
              eq(researchFindings.researchId, novel.researchId),
              eq(researchFindings.userId, ctx.user.id),
              eq(researchFindings.workflowRunId, sourceBriefRunId),
              eq(researchFindings.reviewStatus, "pending")
            ));
        }

        const completedRunIds = [...new Set(artifactRunIds)];
        if (completedRunIds.length) {
          await tx.update(workflowRuns).set({
            status: "succeeded",
            currentStep: "已完成",
            progress: 100,
            summary: "作者已批准本任务生成的小说档案与章节合同",
            error: null,
            workerId: null,
            leaseExpiresAt: null,
          }).where(and(
            inArray(workflowRuns.id, completedRunIds),
            eq(workflowRuns.userId, ctx.user.id),
            inArray(workflowRuns.type, ["full_story_blueprint", "chapter_blueprint", "story_bible", "idea_research", "research_analysis"]),
            eq(workflowRuns.status, "waiting_approval")
          ));
        }
        return { ok: true, alreadyApproved: false };
      });
      return result;
    }),

  createFromBrief: authedQuery
    .input(
      z.object({
        learningBriefId: z.number().int().positive(),
        title: z.string().trim().min(2).max(180),
        genre: z.string().trim().min(1).max(80),
        audience: z.string().trim().min(2).max(180),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const brief = await getDb().query.learningBriefs.findFirst({
        where: and(
          eq(learningBriefs.id, input.learningBriefId),
          eq(learningBriefs.userId, ctx.user.id)
        ),
      });
      if (!brief)
        throw new TRPCError({ code: "NOT_FOUND", message: "学习简报不存在" });
      await ownResearch(brief.researchId, ctx.user.id);
      const { id: runId, workerId, fencingToken } = await startOwnedRun({
        userId: ctx.user.id,
        researchId: brief.researchId,
        type: "creative_positioning",
        title: `创建《${input.title}》`,
        step: "研究结论转化为原创创作定位",
      });
      try {
        const result = await structured(
          "你是小说创意策划。研究简报只提供叙事机制，不得复制参考作品的专名、独特设定、情节组合或表达。输出必须能指导后续人物与章节生产。",
          `书名：${input.title}\n题材：${input.genre}\n目标读者：${input.audience}\n学习原则：\n${brief.principles}\n禁区：\n${brief.avoidances}\n研究报告：\n${brief.report}`,
          z.object({
            logline: z.string().max(4000),
            promise: z.string().max(4000),
            conflict: z.string().max(4000),
            style: z.string().max(4000),
            originalityBoundary: z.string().max(4000),
          })
        );
        const created = await getDb().transaction(async tx => {
          const [ownedRun] = await tx.select().from(workflowRuns).where(and(
            eq(workflowRuns.id, runId),eq(workflowRuns.status, "running"),eq(workflowRuns.workerId, workerId),
              eq(workflowRuns.fencingToken, fencingToken),
              gt(workflowRuns.leaseExpiresAt, new Date())
          )).for("update");
          if (!ownedRun) throw new TRPCError({ code: "CONFLICT", message: "创作定位任务执行权已失效，项目未创建" });
          const [novel] = await tx.insert(novels).values({
            userId: ctx.user.id, researchId: brief.researchId, learningBriefId: brief.id,
            title: input.title, genre: input.genre, audience: input.audience, ...result,
          }).$returningId();
          await tx.update(learningBriefs).set({ status: "confirmed" })
            .where(and(
              eq(learningBriefs.id, brief.id),
              eq(learningBriefs.userId, ctx.user.id)
            ));
          await tx.update(workflowRuns).set({
            status: "succeeded",
            currentStep: "已完成",
            progress: 100,
            summary: "原创创作定位已保存到项目，可继续生成设定候选",
            error: null,
            workerId: null,
            leaseExpiresAt: null,
          }).where(and(
            eq(workflowRuns.id, runId),
            eq(workflowRuns.status, "running"),
            eq(workflowRuns.workerId, workerId),
              eq(workflowRuns.fencingToken, fencingToken),
          ));
          if (brief.workflowRunId !== null) {
            await tx.update(workflowRuns).set({
              status: "succeeded",
              currentStep: "已完成",
              progress: 100,
              summary: "作者已采用本次研究简报创建原创小说项目",
              error: null,
              workerId: null,
              leaseExpiresAt: null,
            }).where(and(
              eq(workflowRuns.id, brief.workflowRunId),
              eq(workflowRuns.userId, ctx.user.id),
              eq(workflowRuns.type, "idea_research"),
              eq(workflowRuns.status, "waiting_approval")
            ));
          }
          return novel;
        });
        stopRunHeartbeat(runId, workerId, fencingToken);
        return { id: created.id, runId };
      } catch (error) {
        const message = await failRun(runId, error, workerId, fencingToken);
        if (error instanceof TRPCError) throw error;
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message });
      }
    }),

  createBlank: authedQuery
    .input(
      z.object({
        title: z.string().trim().min(2).max(180),
        genre: z.string().trim().min(1).max(80),
        logline: z.string().trim().min(5).max(2000),
        audience: z.string().trim().min(2).max(180).default("中文类型小说读者"),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const [created] = await getDb()
        .insert(novels)
        .values({
          userId: ctx.user.id,
          researchId: null,
          learningBriefId: null,
          title: input.title,
          genre: input.genre,
          logline: input.logline,
          audience: input.audience,
          promise: "由作者继续明确",
          conflict: "由作者继续明确",
          style: "清晰、连贯、尊重人物动机",
          originalityBoundary: "不复制现有作品表达与独特设定",
        })
        .$returningId();
      return created;
    }),

  update: authedQuery
    .input(
      z.object({
        id: z.number().int().positive(),
        expectedUpdatedAt: z.date(),
        title: z.string().trim().min(2).max(180),
        genre: z.string().trim().min(1).max(80),
        logline: z.string().max(4000),
        audience: z.string().max(180),
        promise: z.string().max(4000),
        conflict: z.string().max(4000),
        style: z.string().max(4000),
        originalityBoundary: z.string().max(4000),
        status: z.enum(["planning", "writing", "completed", "archived"]),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { id, expectedUpdatedAt, ...values } = input;
      await getDb().transaction(async tx => {
        const [novel] = await tx
          .select()
          .from(novels)
          .where(and(
            eq(novels.id, id),
            eq(novels.userId, ctx.user.id)
          ))
          .for("update");
        if (!novel)
          throw new TRPCError({ code: "NOT_FOUND", message: "小说项目不存在或无权访问" });
        if (novel.updatedAt.getTime() !== expectedUpdatedAt.getTime())
          throw new TRPCError({
            code: "CONFLICT",
            message: "创作定位已被其他操作修改，请刷新后重新保存",
          });
        await tx.update(novels).set(values).where(and(
          eq(novels.id, id),
          eq(novels.userId, ctx.user.id)
        ));
      });
      return { ok: true };
    }),

  generateBible: authedQuery
    .input(z.object({ novelId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const context = await buildNovelContext(input.novelId, ctx.user.id);
      const { id: runId, workerId, fencingToken } = await startOwnedRun({
        userId: ctx.user.id,
        researchId: context.novel.researchId ?? undefined,
        novelId: input.novelId,
        type: "story_bible",
        title: `设计《${context.novel.title}》设定`,
        step: "生成人物与世界规则候选",
      });
      try {
        const result = await structured(
          "你是小说设定设计师。所有输出都是候选，不可视为正史。人物要有可行动目标、恐惧、秘密、知识边界与可复用外貌锚点；世界规则必须可检验。不得模仿具体作品表达。",
          contextText(context),
          z.object({
            characters: z
              .array(
                z.object({
                  name: z.string().max(120),
                  role: z.string().max(120),
                  goal: z.string().max(10_000),
                  fear: z.string().max(10_000),
                  secret: z.string().max(10_000),
                  personality: z.string().max(10_000),
                  appearance: z.string().max(20_000),
                  knowledge: z.string().max(20_000),
                  state: z.string().max(20_000),
                })
              )
              .min(2)
              .max(5),
            worldRules: z
              .array(
                z.object({
                  title: z.string().max(180),
                  category: z.string().max(100),
                  content: z.string().max(10_000),
                })
              )
              .min(3)
              .max(6),
          })
        );
        await getDb().transaction(async tx => {
          const [ownedRun] = await tx.select().from(workflowRuns).where(and(
            eq(workflowRuns.id, runId),eq(workflowRuns.status, "running"),eq(workflowRuns.workerId, workerId),
              eq(workflowRuns.fencingToken, fencingToken),
              gt(workflowRuns.leaseExpiresAt, new Date())
          )).for("update");
          if (!ownedRun) throw new TRPCError({ code: "CONFLICT", message: "设定生成任务执行权已失效，候选未保存" });
          await tx.insert(characters).values(
            result.characters.map(c => ({
              ...c,
              novelId: input.novelId,
              userId: ctx.user.id,
              workflowRunId: runId,
              status: "candidate" as const,
            }))
          );
          await tx.insert(worldRules).values(
            result.worldRules.map(r => ({
              ...r,
              novelId: input.novelId,
              userId: ctx.user.id,
              workflowRunId: runId,
              status: "candidate" as const,
            }))
          );
          await tx.update(workflowRuns).set({
            status: "waiting_approval",
            currentStep: "等待作者审阅人物与规则候选",
            progress: 100,
            summary: `生成 ${result.characters.length} 个人物候选、${result.worldRules.length} 条规则候选`,
            workerId: null,
            leaseExpiresAt: null,
          }).where(and(eq(workflowRuns.id, runId),eq(workflowRuns.status, "running"),eq(workflowRuns.workerId, workerId),
              eq(workflowRuns.fencingToken, fencingToken),
          ));
        });
        stopRunHeartbeat(runId, workerId, fencingToken);
        return {
          runId,
          characterCount: result.characters.length,
          ruleCount: result.worldRules.length,
        };
      } catch (error) {
        const message = await failRun(runId, error, workerId, fencingToken);
        if (error instanceof TRPCError) throw error;
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message });
      }
    }),

  saveCharacter: authedQuery
    .input(characterInput)
    .mutation(async ({ ctx, input }) => {
      await ownNovel(input.novelId, ctx.user.id);
      const { id, ...values } = input;
      if (id) {
        const existing = await getDb().query.characters.findFirst({
          where: and(eq(characters.id, id), eq(characters.userId, ctx.user.id)),
        });
        if (!existing || existing.novelId !== input.novelId)
          throw new TRPCError({ code: "NOT_FOUND" });
        await getDb()
          .update(characters)
          .set(values)
          .where(eq(characters.id, id));
        return { id };
      }
      const [created] = await getDb()
        .insert(characters)
        .values({ ...values, userId: ctx.user.id })
        .$returningId();
      return created;
    }),

  saveRule: authedQuery
    .input(
      z.object({
        novelId: z.number().int().positive(),
        id: z.number().int().positive().optional(),
        title: z.string().trim().min(1).max(180),
        category: z.string().trim().min(1).max(100),
        content: z.string().min(1),
        status: z.enum(["candidate", "confirmed"]).default("confirmed"),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await ownNovel(input.novelId, ctx.user.id);
      const { id, ...values } = input;
      if (id) {
        const existing = await getDb().query.worldRules.findFirst({
          where: and(eq(worldRules.id, id), eq(worldRules.userId, ctx.user.id)),
        });
        if (!existing || existing.novelId !== input.novelId)
          throw new TRPCError({ code: "NOT_FOUND" });
        await getDb()
          .update(worldRules)
          .set(values)
          .where(eq(worldRules.id, id));
        return { id };
      }
      const [created] = await getDb()
        .insert(worldRules)
        .values({ ...values, userId: ctx.user.id })
        .$returningId();
      return created;
    }),

  addForeshadowing: authedQuery
    .input(z.object({
      novelId: z.number().int().positive(),
      sourceChapterId: z.number().int().positive().nullable().default(null),
      targetChapterNumber: z.number().int().positive().nullable().default(null),
      title: z.string().trim().min(2).max(200),
      description: z.string().trim().min(1).max(5000),
      payoffCondition: z.string().trim().max(3000).default(""),
    }))
    .mutation(async ({ ctx, input }) => {
      await ownNovel(input.novelId, ctx.user.id);
      if (input.sourceChapterId) {
        const source = await getDb().query.chapters.findFirst({
          where: and(eq(chapters.id, input.sourceChapterId), eq(chapters.novelId, input.novelId), eq(chapters.userId, ctx.user.id)),
        });
        if (!source) throw new TRPCError({ code: "BAD_REQUEST", message: "埋设章节不属于当前小说" });
      }
      const [created] = await getDb().insert(foreshadowings).values({
        ...input,
        targetChapterNumber: input.targetChapterNumber,
        userId: ctx.user.id,
        payoffNote: "",
        status: "planted",
      }).$returningId();
      return created;
    }),

  updateForeshadowing: authedQuery
    .input(z.object({
      id: z.number().int().positive(),
      sourceChapterId: z.number().int().positive().nullable(),
      status: z.enum(["planted", "developing", "reinforced", "ready", "paid_off", "abandoned"]),
      targetChapterNumber: z.number().int().positive().nullable(),
      payoffChapterId: z.number().int().positive().nullable(),
      payoffCondition: z.string().trim().max(3000),
      payoffNote: z.string().trim().max(3000),
    }))
    .mutation(async ({ ctx, input }) => {
      const current = await getDb().query.foreshadowings.findFirst({
        where: and(eq(foreshadowings.id, input.id), eq(foreshadowings.userId, ctx.user.id)),
      });
      if (!current) throw new TRPCError({ code: "NOT_FOUND", message: "伏笔不存在" });
      if (input.sourceChapterId) {
        const sourceChapter = await getDb().query.chapters.findFirst({
          where: and(
            eq(chapters.id, input.sourceChapterId),
            eq(chapters.novelId, current.novelId),
            eq(chapters.userId, ctx.user.id)
          ),
        });
        if (!sourceChapter)
          throw new TRPCError({ code: "BAD_REQUEST", message: "埋设章节不属于当前小说" });
        if (input.targetChapterNumber != null && !isChapterAfter(sourceChapter.number, input.targetChapterNumber))
          throw new TRPCError({ code: "BAD_REQUEST", message: "预期回收章节必须晚于伏笔埋设章节" });
      }
      if (!canTransitionForeshadowing(current.status, input.status))
        throw new TRPCError({
          code: "CONFLICT",
          message: current.status === "paid_off" || current.status === "abandoned"
            ? "已回收或已废弃的伏笔为终态；如需重新使用，请新建伏笔记录"
            : "不允许该伏笔状态跳转，请按埋设、发展、强化、待回收、回收/废弃的生命周期推进",
        });
      if (input.payoffChapterId) {
        const payoffChapter = await getDb().query.chapters.findFirst({
          where: and(eq(chapters.id, input.payoffChapterId), eq(chapters.novelId, current.novelId), eq(chapters.userId, ctx.user.id)),
        });
        if (!payoffChapter) throw new TRPCError({ code: "BAD_REQUEST", message: "回收章节不属于当前小说" });
        if (payoffChapter.status !== "approved")
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "实际回收章节必须已经正式批准；未完成的计划请填写预期回收章节" });
        if (input.sourceChapterId) {
          const sourceChapter = await getDb().query.chapters.findFirst({
            where: and(
              eq(chapters.id, input.sourceChapterId),
              eq(chapters.novelId, current.novelId),
              eq(chapters.userId, ctx.user.id)
            ),
          });
          if (!sourceChapter || !isChapterAfter(sourceChapter.number, payoffChapter.number))
            throw new TRPCError({ code: "BAD_REQUEST", message: "实际回收章节必须晚于伏笔埋设章节" });
        }
      }
      if (input.status === "paid_off" && !input.payoffChapterId)
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "完成回收必须关联正式章节" });
      if (input.status === "paid_off" && !input.payoffNote.trim())
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "完成回收必须填写回收结果" });
      await getDb().update(foreshadowings).set({
        sourceChapterId: input.sourceChapterId,
        status: input.status,
        targetChapterNumber: input.targetChapterNumber,
        payoffChapterId: input.payoffChapterId,
        payoffCondition: input.payoffCondition,
        payoffNote: input.payoffNote,
      }).where(and(eq(foreshadowings.id, input.id), eq(foreshadowings.userId, ctx.user.id)));
      return { ok: true };
    }),

  addEvent: authedQuery
    .input(
      z.object({
        novelId: z.number().int().positive(),
        chapterId: z.number().int().positive().nullable(),
        title: z.string().trim().min(2).max(200),
        storyTime: z.string().trim().min(1).max(160),
        cause: z.string().default(""),
        outcome: z.string().default(""),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await ownNovel(input.novelId, ctx.user.id);
      if (input.chapterId) {
        const chapter = await getDb().query.chapters.findFirst({
          where: and(
            eq(chapters.id, input.chapterId),
            eq(chapters.novelId, input.novelId),
            eq(chapters.userId, ctx.user.id)
          ),
        });
        if (!chapter)
          throw new TRPCError({ code: "BAD_REQUEST", message: "剧情事件关联章节不属于当前小说" });
      }
      const [created] = await getDb()
        .insert(plotEvents)
        .values({ ...input, userId: ctx.user.id })
        .$returningId();
      return created;
    }),

  createChapter: authedQuery
    .input(
      z.object({
        novelId: z.number().int().positive(),
        title: z.string().trim().min(2).max(200),
        wordTarget: z.number().int().min(300).max(20000).default(2500),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const context = await buildNovelContext(input.novelId, ctx.user.id);
      return await getDb().transaction(async tx => {
        // Serialize chapter numbering per novel. Locking the parent novel row
        // prevents two concurrent requests from allocating the same number.
        const [lockedNovel] = await tx
          .select({ id: novels.id })
          .from(novels)
          .where(and(eq(novels.id, input.novelId), eq(novels.userId, ctx.user.id)))
          .for("update");
        if (!lockedNovel)
          throw new TRPCError({ code: "NOT_FOUND", message: "小说不存在" });
        const [latestChapter] = await tx
          .select({ number: chapters.number })
          .from(chapters)
          .where(and(eq(chapters.novelId, input.novelId), eq(chapters.userId, ctx.user.id)))
          .orderBy(desc(chapters.number))
          .limit(1);
        const number = (latestChapter?.number ?? 0) + 1;
        const [created] = await tx
          .insert(chapters)
          .values({
            novelId: input.novelId,
            userId: ctx.user.id,
            number,
            title: input.title,
            wordTarget: input.wordTarget,
            summary: "",
            plan: "",
            content: "",
            pov: context.people[0]?.name ?? "待定",
            hook: "",
          })
          .$returningId();
        await tx.insert(chapterVersions).values({
          chapterId: created.id,
          userId: ctx.user.id,
          version: 1,
          content: "",
          plan: "",
          changeNote: "创建章节",
        });
        return created;
      });
    }),
});
