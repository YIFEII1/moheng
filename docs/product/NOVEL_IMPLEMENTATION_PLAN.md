# 墨衡 AI 小说产品实施总计划

> 版本：V2.0  
> 日期：2026-12-18  
> 唯一执行分支：`fix/canon-approval-concurrency`  
> 产品范围：AI 小说创作工作台  
> 状态：执行中  
> 本文是当前唯一有效的产品功能实施计划；旧版通用 Agent 平台任务设计已废止。

## 1. 产品目标与边界

墨衡帮助作者完成从创意构思、故事规划、设定维护、持续写作、文学审校到作品交付的完整小说创作过程。

小说策划、世界观设计、人物设计、章节编剧、文学编辑、剧情审校、设定审校和视觉设计属于小说生产流程中的专业职责，不是通用 Agent 平台。

保留必要的底层任务执行、状态、取消、恢复、日志、错误处理和并发保护；不建设通用 DAG 平台、跨领域 Agent 调度、Agent 资源配额或工作流模板市场。

## 2. 当前代码基线

依据分支真实源码审计：
- 现有 Schema 有小说、人物、世界规则、章节、章节版本、候选正文、Canon 变更/事实、事件、伏笔、视觉资产、研究和任务执行等基础模型。
- 已有章节合同 → 候选正文 → 作者接受/拒绝 → Canon 提取 → Canon 逐项审批 → 正文审批的基本链路。
- 已有按章节顺序过滤上下文、作者秘密与角色知识区分、章节版本基线和提取任务 fencing 保护。
- 尚缺少明确的静态人物档案/动态人物状态边界、Canon 版本/retcon、故事结构模型、可解释上下文快照、章节质量报告和修订影响分析。

## 3. 实施原则

1. 先领域契约，后数据库和 API；禁止根据概念清单直接批量建表。
2. 事实、作者设定、模型推断、候选和正式 Canon 必须区分。
3. AI 结果默认候选；正式正文和正史由作者最终确认。
4. 任何修订必须可追溯；不静默覆盖已批准事实。
5. 每个功能必须说明数据来源、写入权、状态迁移、失败行为和上下文使用方式。
6. 每个独立任务完成后，做与改动匹配的静态检查/测试，更新本计划和工程台账，提交并推送。
7. 用户要求暂不进行真实业务测试；未获新的明确要求前，不做真实模型调用、生产数据操作或端到端业务验收。

## 4. 当前执行任务

### NOVEL-001 — 人物静态档案与动态状态边界

<badge>IN_PROGRESS</badge>

子任务状态：NOVEL-001A（UI 语义纠正）= IMPLEMENTED / NOT VERIFIED；NOVEL-001B（全链路读写审计与人物 ID 绑定修复）= IMPLEMENTED / NOT VERIFIED（静态审计完成；代码和测试用例已提交，未执行验证）；NOVEL-001C（作者修订正式状态契约）= DESIGN_COMPLETED / IMPLEMENTATION_DEFERRED_TO_NOVEL-002。

**本任务目标**：消除人物档案字段与章节 Canon 状态事实之间的语义歧义，避免用户修改了 knowledge/state 却误以为会影响 AI 正式上下文。

交付：
- 字段语义表：静态身份/性格/外貌/目标/秘密，与动态状态/角色认知分离。
- 权威来源表：人物基础档案、作者备注、章节状态事实、角色知识事实分别由谁写入、谁审批、何时进入上下文。
- UI 明确标识当前 knowledge/state 字段为作者维护的补充备注，不伪装成已生效动态状态。
- 定义动态状态和角色认知由已批准章节 Canon 事实驱动；作者修正需通过明确的修订入口，而非与事实流双写。
- 形成后续 API/Schema 迁移契约。
- NOVEL-001B 审计报告：`docs/product/NOVEL_001B_CHARACTER_DATA_FLOW_AUDIT.md`。
- NOVEL-001B 代码修复：Canon 提取改用 confirmed character ID 绑定，拒绝无效 ID 和非人物事实的人物绑定；见 `api/chapter-router.ts`、`api/chapter-contract.ts`。
- NOVEL-001C 作者修订正式状态契约：`docs/product/NOVEL_001C_AUTHOR_CANON_REVISION_CONTRACT.md`；明确作者修订必须进入 Canon 版本/Retcon 生命周期，具体实现依赖 NOVEL-002。

验收：
- 不再出现 UI 宣称聚合 knowledge/state 会直接注入上下文、但实际被排除的误导。
- 未批准章节不能改变正式人物状态。
- 角色秘密不能自动变成角色已知信息。
- 既有数据不丢失；本任务不删除旧字段。
- 文档明确后续迁移与兼容策略。

### NOVEL-002 — Canon 事实生命周期与 Retcon

依赖：NOVEL-001  
状态：002A 领域契约完成；002B Schema 与兼容回填代码已实现 / NOT VERIFIED；002C 审批事务、策略测试及 DB 集成测试代码已实现 / NOT VERIFIED（集成测试未执行）；002D 章节来源事实投影与运行时账本代码已实现 / NOT VERIFIED；002E 静态审计完成；002E-1 Schema nullable 与 0013 迁移代码已提交 / NOT VERIFIED，迁移未执行；002E-2 审批事务来源分支已实现 / NOT VERIFIED，作者候选创建 API/UI 仍关闭。
交付：事实身份、版本、故事有效时间、系统记录时间、来源、替代关系、撤销/修订原因、审批状态和派生数据重建契约。  
验收：任意故事时间点能确定有效事实；旧事实可追溯；Retcon 有作者审批和影响清单。  
设计契约：`docs/product/NOVEL_002_CANON_LIFECYCLE_CONTRACT.md`。

### NOVEL-003 — 故事结构领域模型

依赖：NOVEL-001  
交付：作品/卷、主线/支线、人物弧线、冲突线、章节、场景之间的实体边界、关系基数和作者操作流程。  
验收：章节可同时推进多条故事线；故事线有目标、阶段、状态和章节覆盖情况；不把事件文本字段误当成结构模型。

### NOVEL-004 — 角色知识与故事时间模型

依赖：NOVEL-001、NOVEL-002  
交付：知道/未知/误解/怀疑/遗忘、获知方式、发生时间、获知时间、角色和 POV 范围。  
验收：上下文按角色认知和故事时间过滤；作者秘密不泄露给角色。

### NOVEL-005 — 上下文检索与快照

依赖：NOVEL-002、NOVEL-004  
交付：分层上下文、重要性/相关性排序、分区预算、纳入/排除理由、来源引用、ContextSnapshot。  
验收：生成输入可解释、可复现；截断不破坏 JSON 结构；时间与 POV 过滤可验证。

### NOVEL-006 — 卷/故事线/章节/场景规划

依赖：NOVEL-003  
交付：结构规划 API、页面和章节合同关联；支持章节目标、叙事功能、冲突、人物变化、信息揭示和伏笔动作。  
验收：作者能检查多线推进、卷章结构和章节职责。

### NOVEL-007 — 章节质量审查闭环

依赖：NOVEL-005、NOVEL-006  
交付：独立质量报告、问题定位、证据、严重度、修改建议、局部重写和复检。  
验收：硬规则与文学评价分开；问题绑定正文版本；修改后可重检并保留历史报告。

### NOVEL-008 — 修订影响分析

依赖：NOVEL-002、NOVEL-005  
交付：事实/章节修订对人物、事件、伏笔、故事线和下游章节的影响分析。  
验收：作者提交修订前看到影响范围；默认只给建议，不自动覆盖下游正文。

### NOVEL-009 — 连续章节生产

依赖：NOVEL-007、NOVEL-008  
交付：按结构规划生产多章，逐章生成、检查、作者确认和安全停止/恢复。  
验收：每章有独立版本基线和人工检查点；中断不重复提交事实。

### NOVEL-010 — 全书一致性与文学质量报告

依赖：NOVEL-006、NOVEL-007  
交付：设定一致性、时间线、人物弧线、冲突节奏、伏笔回收、章节衔接和文风报告。  
验收：问题有证据定位；客观规则与主观评价分离；作者可标记误报。

### NOVEL-011 — 创作工作区体验重构

依赖：NOVEL-007、NOVEL-009、NOVEL-010  
交付：围绕作者任务组织的写作工作区、审查面板、设定与结构导航、渐进式引导。  
验收：主要写作操作连续、状态清晰、长文阅读舒适、空/错/等待/冲突状态明确。

## 5. 任务依赖图

~~~mermaid
flowchart TD
  A[NOVEL-001 人物档案与动态状态边界] --> B[NOVEL-002 Canon版本与Retcon]
  A --> C[NOVEL-003 故事结构模型]
  A --> D[NOVEL-004 角色知识与故事时间]
  B --> D
  B --> E[NOVEL-005 上下文检索与快照]
  D --> E
  C --> F[NOVEL-006 卷/故事线/章节/场景规划]
  E --> G[NOVEL-007 章节质量审查]
  F --> G
  B --> H[NOVEL-008 修订影响分析]
  E --> H
  G --> I[NOVEL-009 连续章节生产]
  H --> I
  F --> J[NOVEL-010 全书质量报告]
  G --> J
  I --> K[NOVEL-011 创作工作区体验]
  J --> K
~~~

## 6. 当前任务状态

| ID | 任务 | 状态 | 说明 |
|---|---|---|---|
| NOVEL-001 | 人物档案/动态状态边界 | IN_PROGRESS | 001A 已实现未验证；001B ID 绑定修复已提交未验证；001C 契约完成，完整迁移依赖 NOVEL-002 |
| NOVEL-002 | Canon 版本/Retcon | IN_PROGRESS | 002A 契约完成；002B Schema/回填代码已提交、未执行迁移；002C 审批事务、策略测试及 DB 集成测试代码已实现、未验证；002D 章节来源投影与运行时账本已实现、未验证；002E 首轮静态审计完成；002E-1 nullable Schema/0013 迁移代码已实现未验证；002E-2 审批事务来源分支及策略/集成测试用例已实现未验证。作者来源候选创建 API/UI、作者修订 API/UI 与 002E-5 来源分支上下文投影/作者事件时间线已实现，均未验证；002E-6 作者事件消费者审计已提交；002E-7 人物/世界规则/伏笔消费者审计已完成代码修复和静态审查，未验证；002E-8 统一生命周期兼容契约、章节级召回顺序修复、只读统一投影、蓝图/PlotPage/contextText 接入、来源均衡 12,000 字符子预算与召回账本均已提交，未验证。 |
| NOVEL-003 | 故事结构模型 | PENDING | 待领域设计 |
| NOVEL-004 | 角色知识/故事时间 | PENDING | 等待 NOVEL-001/002 |
| NOVEL-005 | 上下文检索/快照 | PENDING | 等待知识模型 |
| NOVEL-006 | 结构规划 | PENDING | 等待 NOVEL-003 |
| NOVEL-007 | 章节质量审查 | PENDING | 等待上下文和结构模型 |
| NOVEL-008 | 修订影响分析 | PENDING | 等待 Canon 版本 |
| NOVEL-009 | 连续章节生产 | PENDING | 等待审查和影响分析 |
| NOVEL-010 | 全书质量报告 | PENDING | 等待结构和审查 |
| NOVEL-011 | 工作区体验重构 | PENDING | 最后实施 |

## 7. 每项任务的标准交付与记录

每项任务必须记录：
- 源码基线和涉及文件；
- 现状/问题/设计决策；
- 数据模型与状态迁移；
- API 契约、权限边界和并发语义；
- UI 流程和作者控制点；
- 测试范围与未验证项；
- 迁移、兼容和回滚策略；
- Commit SHA、CI 状态和剩余风险。

**完成状态标准**：
- PLANNED：尚未开始。
- IN_PROGRESS：设计或实现中。
- IMPLEMENTED：代码已提交，但未完成必要验证。
- VERIFIED：约定的自动化验证通过。
- ACCEPTED：业务验收通过。
- BLOCKED：存在明确依赖或阻塞。

不得把文档完成、静态审查通过或 CI 通过写成业务验收通过。


### NOVEL-002E — 作者来源 Canon 静态审计与兼容模型决策（2026-12-28）

- 状态：STATIC_AUDIT_COMPLETED / DESIGN_DECISION_RECORDED / IMPLEMENTATION_NOT_STARTED。
- 审计基线：`fix/canon-approval-concurrency`，HEAD `4e541cf7c1f480a2569d98faa1038023ddc7eb6f`。
- 审计文件：`db/schema.ts`、`db/migrations/0012_canon_lifecycle_metadata.sql`、`api/chapter-router.ts`、`api/novel-router.ts`、`api/novel-context.ts`、`src/pages/studio/CanonPage.tsx`、Canon 生命周期契约与实施计划。
- 关键发现：
  1. `sourceType` 已包含 `author_entry/author_revision`，但它们只是枚举值；两个 Canon 表的 `chapterId` 均为必填，`canon_changes.baseVersion` 也必填。
  2. `reviewCanon` 无条件锁定来源章节并校验章节版本；审批允许列表只接受 `chapter_extraction/author_revision`，因此 `author_entry` 无法审批，`author_revision` 也被迫伪装成章节来源。
  3. Retcon 目标资格检查无条件要求目标事实来源章节已批准；作者来源目标没有可通过的路径。
  4. `projectCanonFacts` 将 `chapterId` 定义为必填并无条件要求来源章节存在/approved；作者来源事实即使写入也会被排除。
  5. Canon 页面用章节版本判断所有候选是否过期，并无条件展示章节跳转；作者候选会被误判 stale，或显示无效章节入口。
  6. `novel.detail` 已按 novel/owner 查询全部 Canon changes，事实查询也已按 novel/owner 读取，不需要再构造虚假章节 ID；上下文事实读取使用 facts -> changes 的 LEFT JOIN，可承载作者来源，但投影契约必须同步升级。
  7. 当前 Canon 写入集中在 `api/chapter-router.ts`：章节提取写入候选，`reviewCanon` 写入事实。手工作者入口尚不存在；`workflowRunId` 本身可空，不构成阻断。
- 最小兼容模型决策：
  - 采用来源分支模型，不新建通用来源平台或独立作者来源表。
  - `canon_changes.chapterId`、`canon_facts.chapterId` 改为 nullable；`canon_changes.baseVersion` 改为 nullable。章节来源仍要求 chapterId/baseVersion 非空，作者来源必须两者为空。所有历史行保持原值，不回填虚构章节。
  - 作者候选必须有 `sourceType`、`baseCanonVersion`、`validFrom`、`userId`、`createdAt`；`changeId` 作为事实与不可变候选的来源关联。作者来源身份由候选记录、owner/操作者、时间戳和审批记录共同追溯；`sourceAnchor` 可保存作者提供的来源说明，不把它当作身份主键。
  - 作者新增要求作者明确提供正整数 `validFrom`（章节顺序锚点）；作者 Retcon 继承目标事实原始 `validFrom`，不可借修订改变原始生效时间。当前不引入故事日期/场景时钟。
  - 审批事务按来源分支校验：章节来源锁章节并校验 baseVersion；作者来源不锁章节、不检查章节版本，但仍锁 novel/change、校验 baseCanonVersion、人物归属、候选状态并在同一事务写事实/递增 canonVersion。
  - Retcon 目标若来自章节来源，仍要求目标来源章节 approved；若来自作者来源，则要求目标来源候选已 approved、来源类型合法且事实/候选/作品/owner 关联完整。两类来源都必须满足 factKey/revision/人物一致、无已发布后继等现有约束。
  - 上下文投影按来源类型分支：章节来源保留来源章节 approved 和章节顺序门控；作者来源要求无 chapterId、来源候选 approved、审批元数据完整，并仅按 validFrom/validUntil 对目标故事时间过滤。账本的 sourceChapterId 改为 nullable，并增加明确来源标识/来源候选 ID。
  - 作者来源事实不伪造章节号、不通过章节 approved gating；作者来源 event 的 plot_events 派生暂缓到 002E-5；在上下文查询按 validFrom 过滤之前，不写入会被章节 ID 查询遗漏的事件投影。
  - Canon UI 按 sourceType 展示“章节提取/作者新增/作者修订”，仅章节来源展示正文版本 stale 和章节跳转；作者来源展示 validFrom、修订原因及 Canon 基线状态。事实列表显示来源类型，不再把 null chapterId 显示成章节 ID。
- 分批实施顺序：
  1. 002E-1：Schema 类型 + 0013 nullable 兼容迁移 + migration journal；先做旧数据 fail-closed 预检，不新增作者写入口。
  2. 002E-2：抽离来源分支审批策略，升级 Retcon 目标来源检查；保持 novel 锁、Canon 版本和事务顺序。
  3. 002E-3：新增 author_entry 候选 API 与页面入口，只交付新增事实。
  4. 002E-4：新增 author_revision 候选 API/UI，复用已存在的 Retcon 生命周期，支持作者来源目标与章节来源目标。
  5. 002E-5：上下文投影 ledger 和事实来源 UI；补齐作者来源时间边界/未审批/Retcon 链测试用例。
- 本轮不修改业务 Schema/API/UI，不新增迁移；上述内容是基于源码的设计决策，不代表代码已支持作者来源。

### NOVEL-002E-1 — Schema nullable 与 0013 兼容迁移（2026-12-28）

- 状态：CODE_IMPLEMENTED / NOT_VERIFIED；数据库迁移未执行。
- `db/schema.ts`：`canon_changes.chapterId`、`canon_facts.chapterId` 改为 nullable；`canon_changes.baseVersion` 改为 nullable。索引和其他字段不变。
- 新增 `db/migrations/0013_canon_author_source_nullable.sql`：DDL 前 fail-closed 检查 novel/owner、chapter/novel/owner、fact/change/novel/owner/sourceType/chapter 关联；章节来源必须保留 chapterId/baseVersion；旧 Schema 下若作者来源记录仍带 chapterId/baseVersion，则拒绝迁移，不自动转换；通过后仅修改列可空性，不回填、不改写历史行。
- 更新 migration journal，新增 idx=13。作者写入入口仍关闭；002E-2 完成应用层来源组合校验前不得写入作者来源记录。
- 未运行 drizzle-kit、数据库迁移、测试、TypeScript、lint 或 build。


### NOVEL-002E-2 — 审批事务来源分支（2026-12-28）

- 状态：CODE_IMPLEMENTED / NOT_VERIFIED；作者来源候选创建 API/UI 未开放。
- `api/chapter-contract.ts`：新增 `hasValidCanonSourceShape`，对章节提取、作者新增、作者修订的字段组合实施 fail-closed 校验。
- `api/chapter-router.ts`：`reviewCanon` 按来源分支锁定章节；作者来源不查询章节、不校验 baseVersion，但仍在 novel 锁内校验 baseCanonVersion。Retcon 目标按目标事实来源分支检查章节批准或作者来源候选批准状态。
- 事实写入使用显式 validFrom，作者来源不伪造 chapterId，作者事件可写入无章节来源的 plot_events。
- 章节兄弟候选重基线、章节状态回写和 workflow 完成逻辑保留原有章节/工作流条件分支。
- 新增策略测试及 router DB 集成测试用例；全部仅编写/静态审阅，未执行。当前不得标记 VERIFIED 或 ACCEPTED。


### NOVEL-002E-3 — 作者新增事实 API/UI（2026-12-28）

- 状态：CODE_IMPLEMENTED / NOT_VERIFIED；数据库迁移仍未执行。
- 新增作者新增候选 API 与 Canon 页面表单。候选在 novel 锁内获取 Canon 基线，明确 validFrom，人物状态/知识校验已确认人物；候选只进入 pending，不直接发布。
- 作者来源候选以 Canon 版本判断 stale；事件类型暂不开放，待 002E-5。
- 新增 schema 单元测试和路由 DB 集成测试用例，未执行。


### NOVEL-002E-4 — 作者修订正式事实 API/UI（2026-12-28）

- 状态：CODE_IMPLEMENTED / NOT_VERIFIED；数据库迁移未执行，自动化验证未运行。
- 新增 `authorCanonRevisionSchema`、`chapter.createCanonRevision` 和 Canon 页面“修订正式事实”入口。
- 请求只提交目标 fact ID、新标题、新内容、修订原因。服务端从目标事实及来源候选继承 factKey、revision+1、kind、characterId、validFrom；客户端不能覆写这些身份与时间字段。
- 目标校验：owner/novel/change 关联一致；source change 已批准；事实审批元数据、factKey/revision/validFrom 完整；章节来源章节已批准，作者来源字段组合合法；目标未被替代且 validUntil 为空；人物绑定仍指向当前作品的 confirmed 人物。
- 创建事务锁顺序与 reviewCanon 对齐：novel → source change → source chapter（如有）→ target fact。候选使用锁内 canonVersion，保持 pending，不创建 fact、不递增 Canon 版本。
- 页面仅列出尚无后继版本的当前事实；修订原因必填。批准后复用 reviewCanon 的既有 Retcon 事务，生成新事实并通过 supersedesFactId 保留历史版本。
- 新增单元与 DB 集成测试源码，未执行。不得将代码实现标记为 VERIFIED/ACCEPTED。

- 追加防重：同一目标事实已有 pending author_revision 时，服务端在作品锁内拒绝重复创建；单元/DB 用例源码已补齐，未执行。


### NOVEL-002E-5 — 作者来源上下文投影与事件时间线（2026-12-28）

- 状态：CODE_IMPLEMENTED / NOT_VERIFIED；自动化验证与迁移均未执行。
- buildNovelContext 扩展读取 CanonChange 的 status/sourceType/chapterId/validFrom/baseVersion/baseCanonVersion/workflowRunId/novelId/userId，并与 CanonFact 的来源和审批元数据交叉核验。
- projectCanonFacts 支持 author_entry/author_revision 的 chapterId=NULL 分支：必须有 approved 来源候选、无章节/正文版本/workflow 伪关联、来源 owner/novel/type/validFrom 一致、事实审批元数据完整；故事时间统一采用 validFrom inclusive、validUntil exclusive。
- 章节来源继续要求来源章节 approved 和来源字段一致；账本 sourceChapterId nullable，并记录 sourceChangeId。Retcon 链的前序发布、factKey/revision、分叉、循环和悬空目标保护保留。
- 作者 event 现在可创建/审批；它以 CanonFact 的 validFrom 进入“作者维护的正史事件”提示词片段，不创建 chapterId 伪造的 plot_events 记录。
- 更新人物知识边界提示，避免将作者来源的已批准人物状态/知识排除在规则之外。
- 增加作者来源投影、时间边界、Retcon、事件上下文测试源码；未执行测试、类型检查、lint、build 或数据库迁移。

- 作者 knowledge 在人物知识变更记录中携带 storyChapter；作者 foreshadowing 进入专用正史伏笔片段，均复用同一时间投影结果。

- PlotPage 增加作者正史事件与作者正史伏笔的可见投影：仅展示来源候选已批准、事实审批元数据完整且未被后继替代的当前版本；作者事件不伪造章节定位。

- 下游接入：PlotPage 显示作者事件/伏笔；completeFullProject 在事件存在性检查、蓝图生成输入和 eventCount 中纳入当前已批准作者 Canon 事件。


### 2026-12-28 — NOVEL-002E-6 作者事件消费者审计

- 创作定位概览事件计数改为合并已批准、当前有效的作者 Canon event；不再只统计 plot_events。
- PlotPage/NovelOverviewPage 改为消费 `canonProjection.facts`，统一复用来源归属、审批元数据、时间边界与 Retcon 完整性过滤，避免 UI 自行重复实现审批判断。
- completeFullProject 与 contextText 已使用统一 Canon 投影；传统 plot_events 与作者 Canon 事实仍分表存储、在消费者层组合。
- 状态 CODE_IMPLEMENTED / NOT VERIFIED，未运行任何实际测试或构建。


### 2026-12-29 — NOVEL-002E-7 人物知识、世界规则与伏笔下游消费者审计

- 状态：CODE_IMPLEMENTED / STATIC_AUDIT_COMPLETED / NOT VERIFIED。
- 审计报告：`docs/product/NOVEL_002E_7_DOWNSTREAM_CONSUMER_AUDIT.md`。
- 人物知识/状态：确认章节合同、正文生成、Canon 提取均通过统一 `contextText`；characters.knowledge/state 不作为动态状态权威；角色知识仍携带 characterId 和故事时间。POV 级服务端过滤未完成，依赖 NOVEL-004 的稳定 POV 人物身份模型。
- 世界规则：静态 world_rules 只纳入 confirmed 基础规则；动态 world_rule Canon 事实由 projectCanonFacts 按 validFrom/validUntil 和 Retcon 链过滤。首批章节蓝图入口原先遗漏作者来源世界规则时间线，本轮已补入。
- 伏笔：传统 foreshadowings 与作者 Canon foreshadowing 仍是两套生命周期模型；首批章节蓝图此前遗漏两类伏笔，本轮已补入；尚未合并状态、回收信息和跨来源身份，不做文本猜测去重。
- 修复 E7-01：completeFullProject 拒绝未审批人物/规则候选；仅传 confirmed 档案；传入统一投影后的作者人物状态、知识、世界规则、伏笔和传统活动伏笔；eventCount 使用合并事件时间线。
- 修复 E7-02：contextText 收到 chapterId 但当前上下文快照找不到目标章节时 fail-closed，避免意外退化为无时间边界的全量正史上下文；新增测试源码。
- Commit：`e07323ae1ba9af34a7010d1a827d28dc5ca169b3`、`8e2ce2684105c7f110b1cefe90dd8172a6ec7d7e`、`533cb7dbd728151c8bacd6bee092c1baff8f91ab`、`1ffb7b45206c8d7392e6a8b0ce99f2749427349d`、`d145cd2db908deb873f4aa2e5a20a1a6fe59e254`、`9571c31aeb51d955e79c294498565bff07541e47`。
- 验证边界：未运行 Vitest、TypeScript、lint、build、CI、数据库迁移、真实模型调用或业务测试。测试用例仅补充源码，不能标记 VERIFIED/ACCEPTED。
- 下一步：NOVEL-002E-8 已完成统一契约设计和 E8-01 章节级伏笔召回顺序修复（未验证）；继续实现只读统一投影适配器、可解释召回账本，再审计 Canon 版本变化后的派生数据、缓存与章节上下文快照失效链路。


### 2026-12-29 — NOVEL-002E-8 伏笔生命周期统一契约与召回审计

- 状态：STATIC_AUDIT_COMPLETED / COMPATIBILITY_CONTRACT_RECORDED / PARTIAL_CODE_FIX / NOT_VERIFIED。
- 审计报告：`docs/product/NOVEL_002E_8_FORESHADOWING_LIFECYCLE_CONTRACT.md`。
- 明确传统 `foreshadowings` 是有管理状态与回收字段的生命周期记录；作者 Canon `canon_facts.kind=foreshadowing` 是受审批、故事时间与 Retcon 约束的版本事实。两者不是同一种状态机。
- 统一契约采用 namespaced identity（`legacy:<id>` / `canon:<factId>`）、来源类型、原始记录 ID、埋设/预期/实际回收锚点、生命周期模型、管理状态/投影状态及 provenance；缺失信息保留 null。
- 明确不按标题/描述/hash 自动去重；Canon validUntil 或 superseded 不能推断为故事内 paid_off；Canon 当前有效也不能映射成传统 planted/developing/ready。
- E8-01 修复：章节级上下文在 SQL 层先按已批准前序章节过滤传统伏笔来源，再应用 120 条上限，避免未来/不相关的近期伏笔先占用名额。无目标章节的管理视图仍保持最近更新优先的 120 条限制。
- 遗留：55,000 字符总预算仍可能二次截断；传统伏笔 sourceChapterId 为空时不会进入章节级上下文；后续应实现只读统一投影适配器与可解释召回账本，不擅自改变现有状态和数据。
- 未运行 Vitest、TypeScript、lint、build、CI、数据库迁移、模型调用或业务测试；不得标记 VERIFIED/ACCEPTED。


### 2026-12-29 — NOVEL-002E-8 第二阶段：统一投影与召回账本

- 状态：CODE_IMPLEMENTED / STATIC_AUDIT_COMPLETED / NOT_VERIFIED。
- `buildForeshadowingProjection()` 作为只读兼容层，生成 `legacy:<id>` / `canon:<factId>` 身份，不做文本去重，不改变双来源写入权威。
- 统一投影已接入 PlotPage、completeFullProject 首批章节蓝图与 contextText；Canon 仅从已通过 projectCanonFacts 的当前作者事实进入，传统管理状态/回收字段原样保留。
- 管理页仍显示 paid_off/abandoned 传统记录；模型上下文仅注入活动传统伏笔和当前 Canon 伏笔，避免终态伏笔继续影响生成。
- 召回子预算 12,000 字符；先对传统/Canon 来源各保留 50% 初始容量，再按剩余容量二次填充。排序依据传统明确状态、预期回收锚点、故事锚点和 identity；Canon 不伪造生命周期优先级。
- `foreshadowingProjection.ledger` 逐条记录纳入/排除、原因和字符数；账本不进入模型提示词。PlotPage 提示因子预算未纳入的数量。
- 新增统一身份/生命周期差异、预算排除、无来源章节过滤、来源均衡和终态管理可见性测试源码；未执行。
- 仍受整体 55,000 字符上下文裁剪影响；12,000 字符是伏笔子预算，不是全局上下文保证。
- 未运行 Vitest、TypeScript、lint、build、CI、数据库迁移、真实模型调用或业务验收。


### 2026-12-31 — NOVEL-002E-8 E8-4 显式关联与 Canon 回收事件设计

- 状态：DESIGN_RECORDED / IMPLEMENTATION_PENDING / NOT_VERIFIED。
- 契约：`docs/product/NOVEL_002E_8_4_FORESHADOWING_LINK_AND_PAYOFF_CONTRACT.md`。
- 设计决策：传统记录身份 `legacy:<id>`、Canon 版本身份 `canon:<factId>`、Canon 逻辑身份 `factKey` 分层；跨来源关系由作者显式确认，不以文本相似度、标题、描述或 hash 推断。
- 关联记录采用独立持久化关系，保存传统记录 ID、Canon logical key、作者确认时的具体 Canon fact ID、状态和操作者审计信息；解除关联采用撤销记录，不物理删除历史。
- Canon payoff 采用独立 append-only 生命周期事件，回收记录、回收撤销和放弃均为显式事件；Retcon 替代事实不自动撤销 payoff，只有经审批的撤回事件才能改变当前回收投影。
- `validUntil` 只表示事实有效区间边界，不代表实际回收。传统状态与 Canon payoff 不自动镜像，关联只用于管理聚合与导航。
- 实施拆分：E8-4A schema/加法迁移和预检；E8-4B 关联 API；E8-4C payoff 事件 API/投影；E8-4D 管理视图折叠与差异展示；E8-4E 并发、权限、Retcon 和事件链测试。
- 本提交只完成契约决策，尚未新增 schema、迁移、API、UI 或测试；未执行 Vitest、TypeScript、lint、build、CI、数据库迁移或业务验收。
- 提交：`3020e4d54c193901cb77cb9f1435d1d97843e06f`。

 
### 2026-12-31 — NOVEL-002E-8 E8-4A：关联与回收事件存储层

- 状态：SCHEMA_IMPLEMENTED / NOT VERIFIED；迁移未执行，API/UI 尚未实现。
- `db/schema.ts` 新增 `foreshadowingLinks` 和 `canonForeshadowingEvents`：前者记录作者确认的传统记录 ↔ Canon logical key/具体 fact 版本关联及撤销元数据；后者记录 Canon payoff/retraction/abandoned 事件、事实版本、故事章节快照、审批状态和 supersedes 关系。
- 新增 `db/migrations/0014_foreshadowing_links_and_payoff_events.sql`，仅 CREATE 两张新表与索引；不回填历史关联、不改写旧伏笔、不创建猜测性 payoff。
- 更新 `db/migrations/meta/_journal.json`，登记 idx=14。
- MySQL active-only 部分唯一索引不可移植；后续关联 API 必须在事务内锁定 owning novel，校验两个 active endpoint 后再插入，确保一个 legacy 记录和一个 Canon logical key 各自最多一个 active link。该并发约束目前尚未由 API 实现。
- Commit：schema `7e4e5808477ac60ffb642e64a9480b2b62db02ff`；migration `9cfe992e63b077174a2bdcdc4892a46d414d441d`；journal `08c20685db107f35aa22752212ceed2a59608412`。
- 未运行 drizzle-kit、Vitest、TypeScript、lint、build、CI 或数据库迁移；不得标记 VERIFIED/ACCEPTED。
