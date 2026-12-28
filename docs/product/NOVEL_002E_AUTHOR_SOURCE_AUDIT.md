# NOVEL-002E 作者来源 Canon 静态审计报告

> 日期：2026-12-28  
> 分支：`fix/canon-approval-concurrency`  
> 审计基线：`4e541cf7c1f480a2569d98faa1038023ddc7eb6f`  
> 状态：STATIC_AUDIT_COMPLETED / DESIGN_DECISION_RECORDED / IMPLEMENTATION_NOT_STARTED

## 1. 审计范围

- `db/schema.ts` 与 `db/migrations/0012_canon_lifecycle_metadata.sql`
- `api/chapter-router.ts` 的 Canon 提取和 `reviewCanon`
- `api/novel-router.ts` 的作品详情数据读取
- `api/novel-context.ts` 的事实查询、投影和上下文注入
- `src/pages/studio/CanonPage.tsx` 与 `novel-types.ts`
- `NOVEL_002_CANON_LIFECYCLE_CONTRACT.md` 与实施计划

本报告是静态源码审计，不代表数据库、运行时或业务验收。

## 2. 结论摘要

当前 Schema 虽已声明 `author_entry`、`author_revision` 两种 sourceType，但它们尚不构成可运行的作者来源流程。阻断发生在四层：

1. **数据模型**：`canon_changes.chapterId`、`canon_facts.chapterId` 和 `canon_changes.baseVersion` 均为 NOT NULL。
2. **审批事务**：`reviewCanon` 无条件锁定来源章节并校验章节版本；来源白名单排除 `author_entry`；Retcon 目标无条件要求来源章节已批准。
3. **上下文投影**：`CanonProjectionFact.chapterId` 与 ledger 的 `sourceChapterId` 是必填 number；投影无条件要求来源章节存在且 approved。
4. **作者 UI**：所有候选都按章节版本判断 stale，并无条件显示章节跳转；作者来源候选会被误判或呈现无效导航。

因此不能只新增页面按钮，也不能仅把 chapterId 改 nullable 后就宣称完成。

## 3. 逐层审计结果

### 3.1 Schema 与迁移

| 对象 | 当前事实 | 作者来源影响 |
|---|---|---|
| canon_changes.chapterId | 必填 | 无法表达无章节来源候选 |
| canon_changes.baseVersion | 必填 | 无法表达不依赖章节正文版本的候选 |
| canon_facts.chapterId | 必填 | 无法表达作者来源事实 |
| canon_changes.baseCanonVersion | nullable | 应用审批时已要求有效基线；作者候选需强制提供 |
| canon_facts.changeId | 必填且唯一 | 可继续作为事实到不可变候选的来源关联 |
| workflowRunId | nullable | 手工作者操作可保持 NULL，不需要伪造 workflow |
| sourceType | 已包含四种来源 | 只是枚举，不会自动改变事务/投影语义 |
| sourceAnchor | varchar(255) nullable | 可存可选作者来源说明，不应充当来源身份主键 |

0012 的历史回填已按章节来源建立事实身份和时间锚点。0013 不应重写历史来源，只需预检既有章节关系后放宽列可空性。

### 3.2 写入与审批

- 当前章节提取在 `chapter-router.ts` 写入 `canon_changes`，明确设置 chapterId、baseVersion、sourceType=chapter_extraction、baseCanonVersion 和 validFrom。
- 当前事实仅由 `reviewCanon` 写入 `canon_facts`。
- `reviewCanon` 先读取候选路由键，再锁 novel、change、chapter；chapter 锁定是无条件的。
- 审批仅接受 chapter_extraction 和 author_revision；author_entry 会被拒绝。
- 所有批准都比较章节 baseVersion；作者来源没有章节版本可供比较。
- Retcon 目标来源章节查询无条件执行，因此作者来源事实无法成为合法目标。
- 章节候选的 chapter 状态更新、兄弟候选重基线和 workflow 完成逻辑均依赖 chapterId/workflowRunId；作者来源必须跳过章节专属分支，不能以 NULL 参与普通等值查询。

### 3.3 读取与投影

- `novel.detail` 按 novelId/userId 查询完整 changes，不依赖 chapterIds。
- `buildNovelContext` 按 novelId/userId 读取 facts，并 LEFT JOIN canon_changes 取 characterId；这一读取结构可承载作者来源。
- `projectCanonFacts` 仍把 chapterId 当必填，并先做 chapterById 查找；作者来源会得到 source_chapter_missing。
- 对章节来源，source chapter approved 和章节顺序边界必须保留。
- 对作者来源，必须改为验证 sourceType、chapterId=NULL、changeId 来源候选 approved、owner/novel 关联和审批元数据，再只按 validFrom/validUntil 判断故事时间。
- ledger 的 sourceChapterId 应 nullable，并显式增加 sourceChangeId，不能用虚构 chapterId 补齐。

### 3.4 UI

- CanonPage 当前 pending 候选通过 change.chapterId 找章节，并以 chapter.version !== change.baseVersion 判断 stale。
- 作者来源候选应按 baseCanonVersion 冲突状态判断，不使用章节版本 stale。
- 章节来源保留“对照正文”链接；作者来源不显示章节跳转。
- 事实列表应按 sourceType 显示“章节提取/作者新增/作者修订”，不能把 null chapterId 渲染成章节编号。
- 作者候选需要展示 validFrom、修订原因、来源说明和 Canon 基线，审批动作仍由作者确认。

## 4. 最小兼容模型决策

采用**来源分支模型 + nullable chapterId**，不引入通用来源平台或额外作者来源表。

| 字段 | 章节来源 | 作者来源 |
|---|---|---|
| changes.chapterId / facts.chapterId | 必填 | NULL |
| changes.baseVersion | 必填 | NULL |
| baseCanonVersion | 必填 | 必填 |
| validFrom | 章节号/兼容锚点 | 作者明确指定正整数章节锚点 |
| workflowRunId | 可空 | NULL |
| provenance | chapterId + 正文版本 + changeId | userId + createdAt + sourceType + changeId + approvedAt/approvedBy |

当前产品是单作者 owner 模型，候选 userId/createdAt 与事实 approvedAt/approvedBy 足以追溯作者提交和批准。sourceAnchor 只作为可选说明/定位，不作为主身份。多协作者身份模型不在本批次扩展。

### 时间规则

- author_entry 必须明确提供 validFrom，禁止默认当前章节或系统时间。
- 当前 validFrom 仍按章节序号解释；N 表示从第 N 章开始生效。
- author_revision 必须继承目标事实 validFrom；Retcon 不得改写原始生效时间。
- 角色获知时间和 POV 可见性仍由 NOVEL-004 处理。

## 5. 分批实施建议

1. **002E-1 Schema/迁移**：changes.chapterId、facts.chapterId、changes.baseVersion 改 nullable；新增 0013 迁移。迁移先校验现存 change/fact 的 chapter/novel/owner/change 关联，历史行保持原样。
2. **002E-2 审批事务**：来源分支校验；章节来源保留章节锁和 baseVersion，作者来源只依赖 novel Canon 基线；更新 Retcon 目标来源批准判断。
3. **002E-3 作者新增**：author_entry 候选 API/UI，作者明确选择 validFrom，批准后产生新 factKey/revision=1。
4. **002E-4 作者修订**：author_revision 候选 API/UI，必须选目标事实并填写原因，继承 factKey/revision+1/validFrom。
5. **002E-5 投影/UI/测试**：作者来源纳入投影账本；补来源缺失、未批准候选、时间边界、Retcon 多级链和章节来源回归测试用例。

每一批先静态审查并补测试用例；按现有约束不执行测试、迁移或业务验收。

## 6. 必须保持的安全不变量

- 作者候选在批准前绝不进入正式上下文。
- 作者来源不得伪造 chapterId、chapter version 或 workflowRunId。
- 所有来源类型必须与 chapterId/baseVersion 的空值组合严格匹配；矛盾组合 fail-closed。
- 所有批准仍锁 novel 并校验 baseCanonVersion，事实写入、候选状态和 canonVersion 原子提交。
- 作者来源 Retcon 仍必须指向同一作品已批准事实；不能因目标无章节来源而跳过候选批准检查。
- Retcon 不原地覆盖旧事实；factKey/revision/supersedesFactId/revisionReason 规则不变。
- 章节来源既有审批、上下文发布和 Retcon 行为不得回退。

## 7. 本轮状态与未完成事项

本轮只完成静态审计、最小模型决策和文档同步；未修改 Schema/API/UI，未新增迁移。未运行 Vitest、TypeScript、lint、build、CI、数据库迁移、真实模型调用或业务验收。

下一批建议从 002E-1 开始。0013 迁移和应用层来源组合约束完成前，不应开放作者候选写入入口。


## 8. NOVEL-002E-1 实施进展（2026-12-28）

- `db/schema.ts` 已将 `canon_changes.chapterId`、`canon_facts.chapterId`、`canon_changes.baseVersion` 改为 nullable。
- 已新增 `db/migrations/0013_canon_author_source_nullable.sql` 并在 migration journal 登记 idx=13。迁移先检查来源分支组合及 novel/owner/chapter/change 关联，再修改三列可空性；不回填、不改写历史数据。
- 静态复核确认 Schema 仅修改目标三列，迁移包含 NULL-safe chapterId 关联和 sourceType 一致性检查。
- 状态：代码已提交，迁移未执行；未运行 drizzle-kit、数据库、测试、类型检查、lint 或 build。
- 002E-2 的应用层来源组合校验尚未实现，作者来源 API/UI 仍未开放。


## 9. NOVEL-002E-2 审批事务来源分支实现（2026-12-28）

- 状态：代码与策略测试用例已实现 / NOT VERIFIED；作者来源候选创建 API/UI 仍未开放。
- `reviewCanon` 仍按 novel → change 的全局顺序加锁；章节来源随后锁 chapter 并校验 baseVersion，作者来源不查询/锁定 chapter。
- 统一来源策略 `hasValidCanonSourceShape`：章节提取要求 chapterId/baseVersion/baseCanonVersion/validFrom 合法；作者新增/修订要求 chapterId、baseVersion、workflowRunId 均为 NULL，Canon 基线和 validFrom 为正整数；新增禁止 Retcon 字段，修订必须有 targetFactId 与非空 revisionReason；migration 不作为新审批候选来源。
- 所有批准仍校验当前 novel.canonVersion；作者来源不会绕过作品级锁和 Canon 版本竞争保护。
- Retcon 目标来源分支：章节提取/历史迁移目标要求同作品、同 owner 的来源章节 approved；作者来源目标要求事实与 change 的来源类型/章节空值一致、change 已 approved、无章节/正文版本/workflow 伪来源，且事实具备审批元数据。两类目标继续执行 factKey/revision/人物/类型/未被替代校验。
- 作者来源事实使用显式 validFrom；sourceAnchor 记录 `author:change:<id>`，不构造 chapterId。作者来源 event 可写入 chapterId=NULL 的 plot_events，并用 validFrom 表达故事时间。
- 章节候选的 pending 计数、章节状态回写与 workflow 完成/兄弟候选重基线仍只在各自原有章节/工作流分支执行；作者来源不会触发章节状态或 workflow 更新。
- 尚未提供候选创建 API/UI，因此现阶段只有具备正确数据形状的候选可通过审批；不能将本批理解为作者手工新增功能已交付。
- 测试用例覆盖来源字段组合与 Retcon 作者目标策略；另补实际 router 集成用例源码，均未运行。


## 10. NOVEL-002E-3 作者新增事实入口（2026-12-28）

- 状态：CODE_IMPLEMENTED / NOT_VERIFIED。
- `chapter.createCanonEntry` 仅接受 author_entry；事务先锁定当前 owner 的 novel 行，以锁内 `canonVersion` 写入 `baseCanonVersion`，候选创建不写 canon_facts、不递增 Canon 版本。
- 请求必须显式提供正整数 `validFrom`、非空 title/content 和受控 kind。人物状态/知识必须绑定同作品已确认人物；非人物类型禁止 characterId。
- 暂不开放 event 类型，避免作者来源事件在 002E-5 前无法进入按 validFrom 过滤的剧情事件上下文。候选风险字段默认 medium，仅为作者声明，不代表自动风险评估。
- CanonPage 新增作者新增表单；作者来源候选以 Canon 版本而非章节正文版本判断 stale，且不显示章节跳转。
- 作者来源候选仍须通过既有 reviewCanon 审批事务后才生成 canon_facts。新增策略和 DB 集成测试源码已补充，未运行。


## 11. NOVEL-002E-4 作者修订正式事实入口（2026-12-28）

- 状态：CODE_IMPLEMENTED / NOT_VERIFIED；未执行自动化验证。
- 新增 `authorCanonRevisionSchema` 与 `chapter.createCanonRevision`。请求仅允许提供 novelId、targetFactId、修订后标题/内容和必填修订原因；不接受客户端指定 factKey、revision、kind、characterId 或 validFrom。
- 创建事务以 novel 行作为 Canon 串行化点，按 novel → source change → source chapter（章节来源时）→ target fact 的顺序加锁，与审批事务保持一致。
- 目标必须属于当前 owner/novel，来源候选已批准，事实具有 approvedAt/approvedBy、factKey、正整数 revision/validFrom，且来源类型与候选一致。章节来源要求来源章节已批准；作者来源要求 chapterId/baseVersion/workflowRunId 均为空且来源形状有效。
- 只允许修订当前未被后继替代、validUntil 仍为空的事实。人物状态/知识从目标 change 继承人物绑定，并重新校验人物仍属于当前作品且为 confirmed。
- 新候选写入 author_revision，chapterId/baseVersion/workflowRunId 为 NULL；baseCanonVersion 使用锁内作品版本；validFrom、kind、characterId 从目标继承；审批时沿用 reviewCanon 创建 factKey 相同、revision+1、supersedesFactId 指向目标的正式事实。
- CanonPage 增加“修订正式事实”表单。作者选择当前事实，填写新标题、内容和修订原因；类型、人物、生效章节及版本身份由服务端继承。修订提交后只出现在待审批列表，批准前旧事实仍保持正式状态。
- 新增 schema 单元测试用例，以及 DB 集成用例：作者来源目标的候选创建与字段继承、目标已被替代时拒绝。此前已有的 reviewCanon Retcon 审批集成用例继续覆盖正式发布链路。
- 验证边界：未运行 Vitest、TypeScript、lint、build、CI、数据库迁移或业务验收。实现状态为 CODE_IMPLEMENTED / NOT_VERIFIED。
- 遗留：需要后续静态复核 UI facts 数据投影字段与页面类型推断；002E-5 仍负责作者来源上下文投影、事件时间线与投影账本统一。

- 并发/重复提交补充：作品级 Canon 锁内检查同一 targetFactId 是否已有 pending author_revision；已有待审批修订时拒绝新建，避免同一事实出现多个并行修订候选。集成测试源码覆盖该冲突，未执行。


## 12. NOVEL-002E-5 作者来源上下文投影与事件时间线（2026-12-28）

- 状态：CODE_IMPLEMENTED / NOT_VERIFIED；自动化验证未运行。
- buildNovelContext 的 Canon 查询现在同时读取事实和来源候选的状态、来源类型、章节/时间/版本字段、工作流 ID、作品与 owner 归属字段；投影不会仅凭 canon_facts 行存在就认定来源有效。
- projectCanonFacts 已将来源分为章节来源（chapter_extraction/migration）和作者来源（author_entry/author_revision）。章节来源仍要求来源章节存在且 approved，并校验 change/fact 章节、正文版本来源字段一致；作者来源要求 chapterId/baseVersion/workflowRunId 均为空、来源候选 approved、来源类型/validFrom/作品/owner 一致，以及事实 approvedAt/approvedBy 完整。
- 统一账本的 sourceChapterId 改为 nullable，并新增 sourceChangeId；作者来源记录明确标记来源候选，不再以虚构章节 ID 进入账本。
- 所有来源统一按 validFrom <= 目标章节、validUntil == null 或 validUntil > 目标章节投影；validUntil 为排他边界。作者来源不经过 chapter approved gating。Retcon 链校验仍执行 factKey/revision 连续性、前序发布门控、分叉/循环/悬空目标 fail-closed，并在投影完成后应用 240 条上限。
- 作者 event 已开放新增入口。审批只生成无 chapterId 的 Canon 事实，不伪造 plot_events.chapterId；上下文从已投影作者 event 事实生成独立“作者维护的正史事件”时间线片段，按 validFrom/Retcon 发布状态过滤。
- 提示词的人物知识边界说明已修正为“已批准 Canon 事实 + 来源与故事时间约束”，不再错误限定为必须来自章节。
- 新增纯投影测试：作者来源正常纳入、未审批/字段伪造/跨 owner 排除、validFrom/validUntil 边界、作者 Retcon 发布，以及作者事件在目标章节之前不可见/之后可见；DB 集成测试覆盖作者 event 创建和审批时不产生伪章节 plot_event。
- 验证边界：未运行 Vitest、TypeScript、lint、build、数据库迁移或真实模型调用。状态仍为 CODE_IMPLEMENTED / NOT_VERIFIED。
- 剩余风险：完整 novel 事实集合仍在内存投影，规模增长后的分页/索引优化尚未完成；作者事件以 Canon 事实独立提供给提示词，不回写传统 plot_events 表，依赖下游消费者读取 Canon 上下文而非只读取 plot_events。

- 补充上下文消费：作者来源 knowledge 映射明确输出 storyChapter/validFrom，不再只输出空 chapterId；作者来源 foreshadowing 进入独立“作者维护的正史伏笔”提示词片段，避免只存在于通用 facts 列表而未进入伏笔工作上下文。

- PlotPage 同步消费已批准且仍为当前版本的作者来源 event/foreshadowing：作者事件进入事件因果时间线并标记作者正史来源；作者正史伏笔进入只读伏笔区，修订仍回到 Canon 审批流程。该 UI 不把作者事件伪写为 plot_events。

- 下游消费者补齐：PlotPage 将作者正史事件与传统 plot_events 合并展示，将作者正史伏笔加入只读伏笔区；novel.completeFullProject 的事件前置条件、章节蓝图输入和事件计数也合并读取当前已批准作者事件，避免只读 plot_events 导致作者事件被误判为缺失。


### 作者 Canon 下游消费者审计补充（2026-12-28）

- 发现 NovelOverviewPage 的剧情事件数量只统计传统 `data.events`，修复为合并统一 Canon 投影中的当前作者事件。
- PlotPage 和 NovelOverviewPage 不再从原始 facts 自行重做来源/审批校验，统一消费 `canonProjection.facts`，避免与服务端投影规则分叉。
- 已确认 novel.detail 返回原始事实和投影结果；完整建档与 AI 写作上下文均消费统一投影。静态检查完成，未执行自动化验证。
