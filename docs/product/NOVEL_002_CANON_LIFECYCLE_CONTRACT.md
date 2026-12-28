# NOVEL-002 Canon 事实生命周期与 Retcon 契约

> 版本：V1.0 领域设计稿  
> 日期：2026-12-18  
> 状态：领域设计完成；NOVEL-002B Schema/历史兼容迁移代码已提交，尚未执行数据库迁移或自动化验证  
> 范围：Canon 事实身份、版本、时间、来源、审批、Retcon、并发和上下文投影

## 1. 目标与不可破坏的原则

当前系统已实现章节提取候选、Canon 逐项审批、事实写入和章节批准后的上下文加载，但 `canon_facts` 更接近“审批后的章节事实记录”，尚不是具备完整版本生命周期的事实模型。

本任务要把 Canon 从单纯的章节附属记录升级为可追溯的正史事实流。

不可破坏的原则：
1. AI 提取、作者新增和作者修订都先产生候选；未经作者批准不得改变正式 Canon。
2. 已批准事实不物理删除、不原地覆盖。
3. 故事发生/生效时间与系统记录/审批时间严格分离。
4. 章节正文批准与 Canon 事实审批继续保持两个独立关口。
5. Retcon 必须明确指向被替代事实、说明原因并保留历史。
6. 任何派生的“当前状态”都必须可从事实流重建，不能成为第二个权威写入源。
7. 上下文只加载在目标故事时间点有效、来源已满足发布条件的事实。

## 2. 当前模型的真实限制

现有表：
- `canon_changes`：候选审批记录；`chapterId` 必填，`baseVersion` 实际表示章节版本。
- `canon_facts`：审批后事实；`chapterId`、`changeId` 必填，`changeId` 唯一。
- `canon_facts` 通过 `changeId` 关联 `canon_changes.characterId`，没有独立人物 ID。
- `novels` 没有独立 Canon 版本号。
- 时间主要由章节顺序和数据库创建时间间接表达，没有显式故事有效时间。
- 没有稳定逻辑事实身份、版本链、supersedes/Retcon 关系或作者来源类型。

因此当前模型不能安全表达无章节来源的作者修订，也不能准确回答“故事时间 T 时这条事实是否有效”。

## 3. 领域概念

### 3.1 CanonFact（事实版本）

每条已批准记录代表一个不可变的事实版本：

| 字段语义 | 说明 |
|---|---|
| factId | 当前事实版本的物理标识 |
| factKey | 同一逻辑事实跨版本稳定不变的标识 |
| revision | 同一 factKey 下从 1 递增的版本号 |
| novelId | 作品归属 |
| characterId | 人物状态/知识事实的明确人物归属；其他类型为空 |
| kind/title/content | 事实分类与内容 |
| validFrom | 故事内开始生效的位置/时间锚点 |
| validUntil | 可选的故事内失效锚点；缺省表示尚未终止 |
| recordedAt | 系统首次记录时间 |
| approvedAt / approvedBy | 作者批准时间与操作者 |
| sourceType | chapter_extraction / author_entry / author_revision / migration |
| sourceChapterId | 章节来源；作者直接来源为空 |
| sourceAnchor | 原文段落/场景锚点或作者输入来源定位 |
| supersedesFactId | 本版本替代的旧事实版本；非 Retcon 为空 |
| revisionReason | 修订原因；Retcon 必填 |

`factKey` 表示“同一条逻辑事实的版本组”，不是人物 ID，也不是章节 ID。不能仅凭 kind/title 文本相同就自动合并两条事实。

### 3.2 CanonChange（待审批候选）

候选记录保留提交前信息：
- 来源类型和来源锚点；
- 目标人物（如适用）；
- 候选事实内容与有效时间；
- baseCanonVersion；
- 对 Retcon 必填的 targetFactId、revisionReason；
- pending/approved/rejected 状态。

候选获批后，在同一事务中创建新的不可变 CanonFact 版本，并更新作品 Canon 版本。候选本身保留为审计记录。

### 3.3 Novel Canon Version

在作品级维护单调递增的 `canonVersion`：
- 每次批准新增事实或 Retcon 递增一次；
- 候选提交时记录 `baseCanonVersion`；
- 审批时锁定作品记录并比较版本；
- 版本不匹配时返回冲突，要求作者刷新并重新确认影响；
- 不把章节 `baseVersion` 与作品 `canonVersion` 混为一谈。

## 4. 时间语义

必须区分：

- `validFrom`：故事世界中事实从何时开始生效。
- `validUntil`：故事世界中事实何时失效（可空）。
- `recordedAt`：系统何时收到/保存候选或事实。
- `approvedAt`：作者何时批准其进入正式 Canon。

当前缺少卷/场景和精确故事时钟，第一阶段以章节顺序锚点表达兼容时间：
- 章节提取事实默认锚定来源章节；
- 作者手动新增必须选择章节锚点或明确选择“作品开篇前/全局背景”；
- 不允许将系统创建时间伪装成故事发生时间；
- 暂时无法确定有效时间时，事实可保存为待补充候选，但不得进入依赖精确时间的角色状态投影。

NOVEL-004 再扩展故事内日期、场景顺序、角色获知时间和 POV 时间边界。

## 5. 来源模型

| sourceType | 来源要求 | 进入正式上下文条件 |
|---|---|---|
| chapter_extraction | sourceChapterId 必填，关联章节和正文版本 | Canon 候选获批且来源章节 approved |
| author_entry | sourceChapterId 可空，必须有作者输入记录 | 候选获批且 validFrom 满足目标时间 |
| author_revision | 必须指向 targetFactId，必须有 revisionReason | 候选获批且替代关系原子生效 |
| migration | 保留历史 changeId/章节关系 | 遵循迁移后的兼容发布策略 |

章节来源与作者来源不能伪造彼此的 ID 或来源字段。

## 6. 新增事实、状态变化与 Retcon 的语义

### 新增事实
创建新的 factKey，revision=1。它不替代其他事实。对状态类事实，后续投影规则由 NOVEL-004 处理。

### 状态变化
如果事实表达同一属性随故事推进发生变化，是否终止旧状态必须明确：
- 新状态候选可携带 `supersedesFactId` 或有效区间；
- 不得仅因同一人物出现新状态就自动认定旧状态错误；
- “从受伤恢复”是故事内状态变化，不一定是 Retcon。

### Retcon
当作者认定旧事实在其原本生效时间就是错误时：
1. 必须选中目标旧事实版本；
2. 必须填写修订原因；
3. 新候选继承其逻辑 `factKey`，revision 递增；
4. 审批事务写入新版本并建立 `supersedesFactId`；
5. 旧事实保留为历史版本，不再作为修订后时间线的有效事实；
6. 记录受影响章节/人物/伏笔的待评估关系，供 NOVEL-008 计算。

不得把“故事中后来发生了变化”误判成 Retcon。

## 7. 审批和并发事务

审批 Retcon/作者新增时，事务至少执行：
1. 锁定待审 CanonChange；
2. 校验候选 owner、novel、character 和来源归属；
3. 锁定 novels 记录并校验 `baseCanonVersion`；
4. 对 Retcon 锁定 targetFact，确认其仍为有效版本且属于同一 novel/factKey；
5. 校验人物类事实必须绑定同一小说内 confirmed 人物；
6. 创建不可变 CanonFact 新版本；
7. 写入 supersedes 关系和修订原因；
8. 更新候选状态、reviewedAt、approvedBy；
9. 原子递增 novels.canonVersion；
10. 记录可重建的派生投影失效标记/版本。

重复审批必须在锁定后观察到非 pending 状态并拒绝；并发候选若基线版本过期必须明确冲突，不可静默覆盖。

章节提取候选还要保留现有章节版本基线校验、章节行锁、workflow lease/fencing 校验。

## 8. 上下文投影契约

给定作品、目标章节/场景和故事时间 T：
1. 只考虑已批准事实；
2. 章节来源事实要求来源章节已 approved；
3. 作者来源事实要求自身已批准且有效时间可判定；
4. 只纳入 `validFrom <= T` 且未到 `validUntil` 的事实；
5. 排除被有效 Retcon 替代的旧版本；
6. 角色状态事实进入人物状态分区；
7. 角色知识事实必须匹配角色 ID，且按获知时间/POV 规则过滤；
8. 作者秘密继续独立，不自动转成角色知识；
9. 候选、拒绝、过期或时间未知的事实不得混入正式上下文。

每条纳入/排除记录应保留原因和来源 ID，供 NOVEL-005 的 ContextSnapshot 使用。

## 9. 兼容迁移方案

必须分阶段迁移，不做一次性破坏性重建。

### M1 — 增量 Schema
- 已实现（未验证）：给 novels 增加 canonVersion，默认 1。
- 已实现（未验证）：给 canon_changes 增加 sourceType、baseCanonVersion、validFrom 锚点、targetFactId、revisionReason 等候选字段。
- 已实现（未验证）：给 canon_facts 增加 factKey、revision、sourceType、validFrom/validUntil、sourceAnchor、supersedesFactId、revisionReason、recordedAt、approvedAt/approvedBy。
- 将 chapterId 从“所有来源必填”迁移为“章节来源必填、作者来源可空”，先补来源约束和索引，再允许作者来源。
- 新增自引用 supersedes 外键前，先清理/校验目标版本归属和循环关系。

### M2 — 历史数据回填
- 已实现迁移脚本（未执行）：现存每条 canon_fact 独立生成 factKey，revision=1。
- 已实现迁移脚本（未执行）：sourceType 回填为 chapter_extraction。
- sourceChapterId 保留原 chapterId。
- 已实现迁移脚本（未执行）：validFrom 暂以来源章节顺序锚定，sourceAnchor 标记 `migration:chapter:<id>`；这不是精确故事时间。
- recordedAt 可回填现有 createdAt；approvedAt 可从关联 canon_changes.reviewedAt 回填。
- characterId 继续通过 changeId 关联，不在本阶段删除旧关联。

### M3 — 双读与兼容
- 读取新字段优先；历史空值走兼容投影。
- 新写入必须完整填充来源、版本、时间和审批字段。
- 不对历史事实做未经作者确认的语义推断。
- 上下文新旧投影结果可在静态/自动化层对比；在切换前不得移除旧读取路径。

### M4 — 作者新增/修订入口
- NOVEL-001C 契约落地：独立作者来源候选，不伪造 chapterId。
- 先支持新增事实，再支持 Retcon；每步单独交付和验证。
- Retcon 影响清单在 NOVEL-008 完成前只提供保守提示，不自动修改下游正文。

## 10. 回滚和故障处理

- Schema 采用可回滚的增量迁移；新增字段先允许空值，完成回填后再收紧约束。
- 新写入失败时，CanonChange 保持 pending 或事务整体回滚，不留下半条 CanonFact。
- Canon 版本递增与事实写入必须在同一事务。
- 历史事实不删除；回滚应用代码时仍可由旧字段读取。
- 迁移失败应可重复执行，回填操作必须幂等。
- supersedes 关系异常、循环或跨作品引用时 fail-closed，不发布事实。

## 11. 分阶段交付与验收

| 子任务 | 交付 | 验收 |
|---|---|---|
| NOVEL-002A | 领域字段/状态机/时间/来源契约 | 事实与版本、故事时间与记录时间语义明确 |
| NOVEL-002B | Schema 增量迁移与历史回填 | 历史数据可追溯、迁移幂等、无破坏性删除 |
| NOVEL-002C | 审批事务、Canon 版本和 Retcon | 并发冲突 fail-closed，旧事实保留 |
| NOVEL-002D | 上下文兼容投影 | 仅加载有效且已发布事实，来源可解释 |
| NOVEL-002E | 作者新增/修订入口 | 作者确认后才生效；不伪造章节来源 |

NOVEL-002A 领域契约与 NOVEL-002B Schema/回填代码已提交；NOVEL-002C 审批事务已完成第一阶段实现（IMPLEMENTED / NOT VERIFIED），Retcon 候选创建入口、上下文投影和业务验收仍未完成。所有数据库迁移和实际验证仍需按用户后续许可执行。

## 12. 明确不在本任务范围

- 不建设通用事件溯源平台或通用工作流引擎。
- 不在本阶段实现完整角色心理状态机；由 NOVEL-004 负责。
- 不自动重写下游章节。
- 不把文学判断包装成客观事实。
- 不在缺少故事时间锚点时猜测事实发生时间。


## 13. NOVEL-002B 实施记录（2026-12-18）

- 新增迁移 `db/migrations/0012_canon_lifecycle_metadata.sql` 并登记到 Drizzle journal。
- `novels.canonVersion` 默认 1；`canon_changes` 增加来源类型、Canon 基线版本、章节顺序有效锚点和 Retcon 候选字段；`canon_facts` 增加逻辑事实 key、revision、来源、有效区间、锚点、替代关系、修订原因和审批元数据。
- 历史事实逐条生成 `legacy:<factId>`，revision=1；不按标题/内容合并。sourceType 保留真实来源语义为 `chapter_extraction`，validFrom 使用来源章节 number，sourceAnchor 明确标记迁移锚点。
- 迁移先 fail-closed 检查 Canon change/fact 的章节归属，避免孤儿行被静默跳过；保留原有必填 chapterId/changeId 和唯一 changeId 约束，不提前开放作者来源空章节写入。
- 新的章节提取候选写入 sourceType/baseCanonVersion/validFrom；作者批准时创建事实版本元数据，factKey 使用候选 change ID 派生的唯一身份，revision=1。
- 新增索引 `fact_revision_unique(novelId, factKey, revision)` 与 `fact_supersedes_idx`；暂不添加自引用外键或收紧 nullable 元数据约束，待 002C/回填验收后再收敛。
- 兼容边界：旧的章节审批/Canon 审批流程仍然有效；当前版本尚未启用 canonVersion 并发冲突校验、Retcon 目标验证或作者来源入口，这些属于 NOVEL-002C/002E。
- 提交与验证状态以工程进度台账为准。未执行数据库迁移、Vitest、TypeScript、lint、build 或真实业务验收。


## 14. NOVEL-002C 第一阶段实施记录（2026-12-18）

- `reviewCanon` 事务新增作品级串行化：先读取候选的不可变路由键，再按 `novels -> canon_changes -> chapters -> characters -> target canon_facts` 的顺序加锁，避免不同章节审批绕过同一作品的 Canon 版本保护。
- 审批前校验候选 `baseCanonVersion` 与锁定作品的 `canonVersion`；不匹配时返回 CONFLICT，不写入事实。原有章节 `baseVersion` 检查保留。
- 每次批准新增事实或 Retcon，在同一事务内插入不可变 `canon_facts` 版本、更新候选审批状态并递增 `novels.canonVersion`。
- 为避免同一章节提取批次的多个候选在逐项审批时互相失效，仅将同一 `workflowRunId + novelId + chapterId` 下、仍 pending 且基线等于旧版本的兄弟候选重基线到新版本；其他提取批次不重基线，继续 fail-closed。
- Retcon 审批分支要求 `sourceType=author_revision`、明确 `targetFactId` 和非空 `revisionReason`；目标事实必须属于同一作品/作者、事实类型和人物绑定一致、来源候选已获批、具备版本元数据，且当前没有后继替代版本。新版本继承目标 `factKey` 并将 revision 加一，写入 `supersedesFactId`。
- 非 Retcon 的章节提取仍以 `change:<id>` 建立新 factKey，revision=1。拒绝候选不递增 Canon 版本。
- 章节 Canon 审批与正文审批仍分离；事件派生写入和提取 workflow 完成检查保留在同一事务中。
- **明确未完成**：本阶段没有新增作者修订候选创建 API/UI；现有 `chapterId` 仍为必填，因此尚不能提供完整作者来源 Retcon 工作流。也未实现派生投影失效记录、修订影响清单或 NOVEL-002D 上下文排除 superseded 事实。
- 验证边界：只完成源码级修改与静态阅读；未运行 Vitest、TypeScript、lint、build、数据库迁移、CI 或业务验收。
- 追加边界加固：Retcon 新版本沿用目标事实原始 `validFrom`，不允许修订时无意改变事实最初生效的故事时间锚点；目标事实缺少有效时间元数据时 fail-closed。

- 人物事实审批时重新校验人物仍属于当前作品、仍为 confirmed；人物状态/知识必须有角色 ID，其他类型禁止携带角色 ID。人物行在事务中锁定，避免审批期间人物确认状态被并发修改。

## 15. NOVEL-002C 审批策略测试契约（2026-12-28）

- 将 Canon 基线匹配与 Retcon 候选资格提取为纯策略函数，事务处理器和单元测试共用同一规则，避免测试复制另一套业务判断。
- 新增策略测试覆盖：当前/过期/未来/null Canon 基线；Retcon 正确目标、错误来源、错误目标 ID、空修订原因、来源未批准、缺失 factKey/revision/sourceType/validFrom、事实类型不一致、人物不一致、目标已有替代版本。
- 这些测试只编写未执行；它们验证纯策略，不替代真实 MySQL 并发事务集成测试。
- NOVEL-002C 仍非完整交付：缺少通过实际 router/DB 验证的双事务并发审批、事务回滚和兄弟候选重基线集成覆盖；作者修订候选创建入口也未完成。

## 16. NOVEL-002D 第一阶段上下文投影（2026-12-28）

- `buildNovelContext()` 事实读取增加生命周期元数据：factKey/revision/sourceType/validFrom/validUntil/sourceAnchor/supersedesFactId/recordedAt/approvedAt/approvedBy，保留 changeId -> characterId 的兼容关联。
- 对目标章节 N，故事时间窗口采用章节锚点兼容语义：`validFrom <= N` 且 `validUntil` 为空或 `validUntil > N`（validUntil 按排他边界解释）；同时仍要求来源章节已 approved 且章节号早于/等于目标时间。
- Retcon 旧版本只在替代版本来源章节已 approved 后退出上下文。若替代事实所在章节尚未批准，旧事实继续有效；新事实本身也不会进入上下文。
- `contextText()` 已改为使用统一投影决策函数；只将最终纳入事实发送给模型，完整诊断账本保留在 `buildNovelContext().canonProjection`。
- 新增上下文测试用例：替代章节未批准时保留旧事实；替代章节批准后切换到新事实；按 validFrom/validUntil 过滤时间窗口；多级链、分叉、循环、异常版本和投影后容量限制见第 17 节。
- **仍未完成**：当前 Schema 的 chapterId 仍必填，作者来源事实不能进入本阶段查询；诊断账本尚未持久化；多级/异常 Retcon 链尚无真实数据库数据校验、修复工具和并发集成验证。
- 验证边界：新增测试未执行；未运行 TypeScript、lint、build、数据库迁移或业务验收。

- NOVEL-002C/002D 边界加固：Retcon 只能指向已正式发布的旧事实，即目标事实的来源候选已批准且来源章节也已批准；不能修订尚未发布的章节事实。上下文第二道投影只允许已进入目标时间线的替代事实淘汰前序版本，未批准来源章节的替代事实不能隐藏旧事实。


## 17. NOVEL-002D 第二阶段：可解释事实投影与 Retcon 链完整性（2026-12-28）

- `projectCanonFacts()` 作为统一纯投影决策入口，返回有效事实、逐条 decision ledger 和 integrityErrors；ledger 是运行时诊断数据，不是持久化审计日志。
- 每条事实记录 `factId/factKey/revision/sourceType/sourceChapterId/targetChapterNumber/supersedesFactId/outcome/reason/integrityError`。
- 当前排除原因包括：`source_chapter_missing`、`source_chapter_not_approved`、`source_chapter_after_target`、`valid_from_after_target`、`valid_until_reached`、`invalid_or_missing_temporal_metadata`、`superseded_by_published_fact`、`superseded_predecessor_not_published`、`retcon_chain_integrity_error`、`retcon_branch_conflict` 和 `context_fact_limit_reached`。
- 事实候选查询先按 novel/owner 读取完整集合，再由投影层统一判断来源批准状态、目标章节边界和故事有效时间；240 条上下文上限在完成投影后应用，避免无效/未发布事实提前占满配额。
- 移除原先的多后继 `LEFT JOIN` 过滤。该连接在同一事实同时存在已批准与未批准后继时会产生多行，并可能因未批准分支行错误保留旧事实。
- Retcon 链校验要求后继来源为 `author_revision`、factKey 一致、revision 严格递增且直接前序链已发布。A→B→C 中 B 未发布时，即使 C 来源章节已批准，C 也不能越过 B 生效；B、C 均发布后，A/B 才依次退出当前投影。
- 同一事实存在多个后继时不任意选择分支：保留最后一个无歧义前序事实，将所有冲突分支排除，并输出 integrity error。自环、循环、目标缺失、跨作品/作者目标（在当前作品/owner 查询集合中不可解析）、factKey/revision 不一致均 fail-closed。
- `buildNovelContext()` 暴露 `canonProjection`，供内部诊断读取完整账本；`contextText()` 只将最终纳入的事实发送给模型，不把排除诊断噪声注入创作提示词。
- 新增测试用例覆盖逐项排除原因、多级 Retcon 发布顺序、多后继冲突、自环/版本异常和投影后 240 条上限。用例已编写但按当前要求未执行。
- 新增 `api/canon-approval.integration.test.ts`：通过 `chapterRouter.reviewCanon` 调用真实审批事务，覆盖五类场景：同 Canon 基线的两个候选并发审批仅一个成功；同 workflowRunId 的兄弟候选在首条批准后重基线且可继续审批；不同 workflowRunId 的候选保持旧基线、不被误重基线；审批后续事件投影写入失败时事实、Canon 版本和候选状态整体回滚；两个 Retcon 并发指向同一已发布事实时仅一个成功。此外覆盖 Retcon 目标事实来源章节未批准时拒绝审批并保持候选/版本/事实状态不变。
- 回滚场景使用严格 MySQL SQL mode：Canon 表标题字段允许 255 字符，而事件投影标题字段仅允许 200 字符；以 220 字符事件标题触发事实写入及版本更新之后的投影写入错误，验证事务原子性。测试会先检查全局 SQL mode 是否包含 STRICT。
- 测试由 `RUN_DB_INTEGRATION_TESTS=1` 与 `DATABASE_URL` 双重门控；当前只编写，未执行。新增数据在 afterAll 中清理。
- 边界：作者来源事实仍受 `chapterId` 必填限制；ledger 目前仅为内存诊断，不具备持久化、跨请求复现或历史审计能力；真实 MySQL 并发测试、历史异常数据修复和业务验收仍未完成。


## 18. NOVEL-002E 作者来源模型静态审计与设计决策（2026-12-28）

### 18.1 静态审计结论

现有枚举已包含 `author_entry` 与 `author_revision`，但并不代表作者来源工作流已具备。当前真实阻断点：

- `canon_changes.chapterId`、`canon_facts.chapterId` 均为必填；`canon_changes.baseVersion` 也为必填。
- `reviewCanon` 无条件锁定章节、校验章节版本；审批来源白名单不包含 `author_entry`。
- Retcon 目标校验无条件要求目标事实的来源章节 approved。
- `projectCanonFacts` 的事实类型和 ledger 将 chapterId/sourceChapterId 定义为 number，并无条件检查章节存在、章节 approved。
- Canon 页面把所有候选都按章节版本判断 stale，并无条件提供章节跳转。
- `novel.detail` 已按 novel/owner 读取全部 Canon changes；事实查询按 novel/owner 读取并 LEFT JOIN changes。读取入口无需伪造章节关系，主要改造集中在投影、审批与展示层。

### 18.2 选定方案：显式来源分支 + nullable chapterId

不新增通用来源平台，也不为作者手工操作创建虚构章节。将来源类型作为领域分支，并让章节关联只对章节来源有值：

| 字段 | chapter_extraction / migration | author_entry / author_revision |
|---|---|---|
| canon_changes.chapterId | 必填 | NULL |
| canon_facts.chapterId | 必填 | NULL |
| canon_changes.baseVersion | 必填 | NULL |
| baseCanonVersion | 必填（新候选） | 必填 |
| validFrom | 来源章节号/兼容锚点 | 作者明确选择的正整数章节锚点；Retcon 继承目标值 |
| workflowRunId | 可空，提取批次可有值 | NULL（手工操作不创建伪 workflow） |
| provenance | 章节 ID + 正文版本 + changeId | userId + createdAt + changeId + sourceType + 审批元数据 |

`changeId` 是事实到候选的唯一来源关联；作者身份/提交时间来自候选记录，批准时间/操作者来自事实的 approvedAt/approvedBy。sourceAnchor 是可选来源说明/定位，不充当唯一身份。若未来支持多协作者，再单独引入 createdBy 与授权模型，不在当前单作者 owner 模型中提前扩展。

### 18.3 作者来源时间规则

- 作者新增必须明确指定 `validFrom`，不得默认使用当前章节或系统时间。
- 当前阶段将 validFrom 解释为章节序号锚点；正整数 N 表示从第 N 章开始生效。
- 作者 Retcon 纠正的是原事实在原时间线上的错误，必须继承目标事实 validFrom；不得通过 Retcon 改写生效时间。
- 未来章节的作者事实可先进入 Canon，但在目标章节时间小于 validFrom 时不得进入上下文。
- 角色知识的获知时间、POV 可见性仍由 NOVEL-004 负责；author_entry 不自动表示角色知情。

### 18.4 审批和投影必须按来源分支

- 章节来源：锁定章节、校验 baseVersion；Retcon 目标章节来源仍必须 approved。
- 作者来源：不锁章节、不校验章节 baseVersion；必须锁定 novel/change，校验 baseCanonVersion、owner、人物、候选状态和作者来源元数据。
- 作者来源 Retcon 目标：要求目标 change 已 approved、目标 fact 的 changeId/novel/owner/sourceType 一致，且目标无替代后继；不要求不存在的来源章节 approved。
- 上下文投影：章节来源继续检查来源章节存在且 approved；作者来源检查 chapterId 为 NULL、来源候选已 approved、approvedAt/approvedBy 与 validFrom 等必要元数据完整，再按目标故事时间判断 validFrom/validUntil。
- ledger 的 sourceChapterId 必须允许 NULL，并为作者来源记录 sourceType/sourceChangeId；缺失来源候选或不一致时 fail-closed。
- 章节来源的时间投影、Retcon 链连续性和多后继分叉保护不能因新增作者分支而放宽。

### 18.5 兼容迁移和实施顺序

- 新增 0013 迁移：先验证现有非空 chapterId 对应同 novel/owner 的章节，验证 canon_facts.changeId 仍精确关联同 novel/owner/chapter 的 change；再将两个 chapterId 和 canon_changes.baseVersion 改为 nullable。历史数据不改写、不补造来源。
- Drizzle Schema 同步 nullable；应用层对来源组合实施严格校验：章节来源 chapterId/baseVersion 必填，作者来源两者必须为空；sourceType 不合法或来源字段矛盾一律拒绝。
- 不在本次迁移加入自引用 FK 或复杂 CHECK，避免超出最小兼容改造；在应用策略和集成测试稳定后再评估 DB 级约束。
- 先实现 Schema/迁移，再改审批事务，再提供 author_entry，最后提供 author_revision 和 UI/投影。作者新增与 Retcon 分开交付。
- 回滚时先关闭作者来源入口；nullable 列不影响既有章节来源记录。若应用回滚到不支持 nullable 的旧版本，必须先确认数据库中不存在作者来源行，不能直接部署旧代码。

### 18.6 审计阶段状态

本节记录 002E 首轮审计完成时的状态：当时只完成静态源码审计和设计决策，尚未修改 Schema/API/UI。后续 002E-1 的 Schema 与迁移实现状态见第 19 节。

## 19. NOVEL-002E-1 Schema 与兼容迁移实现记录（2026-12-28）

- `canon_changes.chapterId`、`canon_facts.chapterId`、`canon_changes.baseVersion` 在 Drizzle Schema 中改为 nullable；索引和其他列定义保持不变。
- 新增 `0013_canon_author_source_nullable.sql`。迁移先 fail-closed 检查 change/fact 的 novel、owner、chapter、sourceType 和事实—候选关联；章节来源必须具有真实同作品/owner 章节及非空 baseVersion；作者来源若仍带 chapterId/baseVersion 则拒绝迁移，防止把伪章节来源静默解释为作者来源。
- 事实—候选关联使用 NULL-safe chapterId 相等比较，并要求 sourceType 一致。预检通过后只放宽三列可空性，不更新历史行、不补造来源、不新增 FK/CHECK。
- migration journal 新增 idx=13，tag 为 `0013_canon_author_source_nullable`。
- 状态：迁移代码已提交但未执行；应用层来源组合校验与作者写入入口尚未实现，须先完成 002E-2。


### 19.1 002E-1 静态复核补充

静态复核确认 Drizzle Schema 只将两个 chapterId 与 canon_changes.baseVersion 改为 nullable；既有索引未改。0013 的事实—候选关联使用 NULL-safe chapterId 比较，并要求 novelId、userId、sourceType 一致。此复核仅基于源码文本，未执行 SQL 或数据库迁移。


## 20. NOVEL-002E-2 审批事务来源分支实现记录（2026-12-28）

- `reviewCanon` 的事务锁顺序保持 novel → change →（章节来源才锁 chapter）→ Retcon target fact。作者来源不执行 chapter NULL 等值查询，不锁章节、不比较正文版本。
- 审批策略统一校验来源形状。章节来源必须有 chapterId/baseVersion；author_entry 与 author_revision 必须 chapterId/baseVersion/workflowRunId 全空；二者都要求有效 baseCanonVersion 与 validFrom。author_entry 不得携带 Retcon 目标/原因；author_revision 必须携带目标和非空原因。未知来源（包括 migration 新候选）拒绝审批。
- 两种来源都在 novel 行锁内校验 baseCanonVersion，事实写入、Canon 版本递增、候选状态更新仍处于同一事务。
- Retcon 目标若是章节来源，继续要求其来源章节 approved；若是作者来源，要求来源 change 已 approved、fact/change 的 novel/owner/sourceType/chapter 关联一致且 chapterId/baseVersion/workflowRunId 均为空，并验证 approvedAt/approvedBy。目标事实的 factKey、revision、validFrom、kind、人物绑定及无替代后继约束不变。
- 作者来源事实写入 chapterId=NULL、baseVersion 不进入事实表；validFrom 取候选显式值，Retcon 仍继承目标 validFrom；sourceAnchor 使用 `author:change:<id>` 作为可读来源定位。作者来源 event 的 plot_events 派生暂缓到 002E-5，待上下文按 validFrom 过滤后再接入，避免当前章节事件查询遗漏作者来源事件。
- 章节来源的兄弟候选重基线、章节状态恢复与 workflow 完成逻辑仅在 chapter/workflow 非空时执行，不改变现有章节提取路径。
- 本批不创建 author_entry/author_revision 候选 API 或 UI，写入口继续关闭；只完成审批层对合法来源形状的处理能力。
- 策略/集成测试用例已添加，未执行；未运行 Vitest、TypeScript、lint、build、CI 或数据库迁移。


## 21. NOVEL-002E-3 作者新增候选 API/UI（2026-12-28）

- 新增 `chapter.createCanonEntry`，在 novel 行锁内读取 Canon 版本并创建 author_entry pending 候选；不直接写入 canon_facts，不递增 canonVersion。
- 作者必须明确指定正整数 validFrom；chapterId/baseVersion/workflowRunId/targetFactId/revisionReason 均不伪造。
- 人物状态/知识必须绑定当前作品已确认人物，其他类型禁止人物绑定。
- event 暂不允许作者新增，等待 002E-5 事件上下文 validFrom 投影；本阶段支持 fact、character_state、knowledge、foreshadowing、world_rule。
- CanonPage 提供作者新增表单，显示候选 Canon 基线；作者来源 stale 以 novel.canonVersion 判断。审批仍由作者显式触发。
- 状态：代码与测试用例已提交，未运行测试、类型检查、lint、build、迁移或业务验收。


### NOVEL-002E-4 — 作者修订候选入口（2026-12-28）

- 作者修订 API/UI 已实现：仅接收目标事实、新标题、新内容、修订原因；身份、版本、类型、人物绑定和故事生效时间全部由目标正式事实继承。
- 候选创建必须锁定作品 Canon 版本，确认目标来源候选/章节已批准、目标未被替代、时间/版本元数据完整；作者来源不伪造章节或 workflow 记录。
- 修订候选先 pending，审批后以新 fact revision + 1 和 supersedesFactId 形成版本链，不原地覆盖旧事实。
- 状态 CODE_IMPLEMENTED / NOT_VERIFIED；测试用例已补充但未执行。002E-5 继续处理作者来源上下文投影与事件时间线。

- 同一目标事实最多保留一个 pending 作者修订候选；创建时在 novel 锁内检查并拒绝重复待审批修订，避免并行候选造成审批队列歧义。


### NOVEL-002E-5 — 作者来源时间投影与事件时间线

- 作者来源事实已纳入统一 projectCanonFacts：按来源候选批准状态、来源字段完整性、owner/novel 归属和故事时间判断是否进入上下文。
- sourceChapterId 改为可空，ledger 新增 sourceChangeId；章节来源仍执行章节批准检查，作者来源不再依赖章节记录。
- validFrom 使用包含边界，validUntil 使用排他边界；Retcon 链仍要求前序发布和版本连续，先投影后应用 240 条上下文上限。
- 开放作者 event 候选；作者事件通过 Canon 事实的 validFrom 进入专用提示词时间线，不伪造 plot_events 章节来源。
- 当前实现状态 CODE_IMPLEMENTED / NOT_VERIFIED，测试源码已补充但未执行。

- 作者来源 knowledge/foreshadowing 也通过统一投影进入对应提示词分区：知识记录携带故事章节锚点，作者维护伏笔有独立列表。

- PlotPage 将作者来源事件合并展示到事件因果记录，将作者来源伏笔展示在独立只读区域；两者仅显示已批准且未被替代的版本，修订仍通过 Canon 流程完成。

- 事件消费者统一：PlotPage 与 completeFullProject 均合并读取作者 Canon 事件；不再将“作者事件只存在 Canon、传统 plot_events 无记录”误判为无事件。
