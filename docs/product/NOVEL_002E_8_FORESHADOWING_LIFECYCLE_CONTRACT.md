# NOVEL-002E-8 伏笔生命周期统一契约与上下文召回审计

> 日期：2026-12-29  
> 范围：传统 `foreshadowings` 与作者 Canon `foreshadowing` 的身份、生命周期、回收语义、来源追溯及章节上下文召回。  
> 状态：`STATIC_AUDIT_COMPLETED / COMPATIBILITY_CONTRACT_RECORDED / PARTIAL_CODE_FIX / NOT_VERIFIED`。

## 1. 审计基线与边界

- 分支：`fix/canon-approval-concurrency`。
- 本轮以分支实时文件为准；此前记录的 `9943ad9` 不作为当前文件版本的唯一基线。
- 审查：`db/schema.ts`、`api/novel-context.ts`、`api/novel-router.ts`、`api/foreshadowing.ts`、`src/pages/studio/PlotPage.tsx`、`api/novel-context.test.ts`、产品实施计划与工程进度。
- 不执行 Vitest、TypeScript、lint、build、CI、数据库迁移、真实模型调用或业务测试。

## 2. 当前两类数据的真实语义

### 2.1 传统活动伏笔（`foreshadowings`）

具有可管理生命周期与回收字段：

- 身份：数据库自增 `id`，只在传统伏笔表内稳定；建议领域身份采用 `legacy:<id>`，不得与 Canon fact ID 混用。
- 来源：`sourceChapterId` 可空；`targetChapterNumber` 为预期回收章节。
- 回收：`payoffChapterId`、`payoffCondition`、`payoffNote`。
- 状态：`planted → developing/reinforced/ready → paid_off/abandoned`；`paid_off` 与 `abandoned` 是终态。
- 变更轨迹：当前表只有创建/更新时间，没有独立状态历史、操作者修订说明或完整状态事件账本。
- 写入入口：`novel.addForeshadowing`、`novel.updateForeshadowing`；更新入口校验状态跳转、来源/回收章节归属、回收章节已批准及终态回收说明。

### 2.2 作者 Canon 伏笔（`canon_facts.kind=foreshadowing`）

它是带时间边界和 Retcon 版本链的正史事实，不是传统伏笔管理记录：

- 身份：`canon:<factId>`；其稳定逻辑身份应使用 `factKey`，版本身份为 `factId + revision`，不能用标题或内容做身份。
- 来源：`canon_changes.sourceType`、`changeId`、`validFrom`；作者来源不伪造 `chapterId`。
- 生命周期：通过 Canon 审批、`validFrom/validUntil` 与 `supersedesFactId` 投影决定当前有效版本。
- 回收：当前没有 `payoffChapterId`、`payoffCondition`、`payoffNote` 或明确 `paid_off/abandoned` 状态。
- 因此，`validUntil` 不能直接解释为“已回收”：它可能来自 Retcon 替代或时间有效期边界；被替代也不等于故事内完成回收。
- 当前作者 Canon 伏笔在剧情页只读展示，没有与传统伏笔相同的生命周期编辑能力。

## 3. 统一领域契约（兼容层，不合并物理存储）

统一管理视图/上下文投影应输出以下字段；字段可空，不能伪造来源缺失的数据：

| 字段 | 语义 | 传统伏笔 | 作者 Canon 伏笔 |
|---|---|---|---|
| `identity` | 跨来源无冲突的领域身份 | `legacy:<id>` | `canon:<factId>` |
| `logicalKey` | 同一伏笔跨版本的逻辑身份 | 暂无，保持 null | `factKey` |
| `sourceType` | 来源分类 | `legacy_foreshadowing` | 原始 `author_entry/author_revision` 等 |
| `sourceRecordId` | 原始记录身份 | 表记录 id | fact id |
| `title/content` | 描述 | title/description | title/content |
| `plantedAtChapter` | 故事埋设锚点 | sourceChapterId 映射章节号；空则 null | validFrom |
| `expectedPayoffChapter` | 预期回收锚点 | targetChapterNumber | null |
| `actualPayoffChapter` | 实际回收章节 | payoffChapterId 映射章节号 | null |
| `payoffCondition/note` | 回收条件与结果 | 原值 | null |
| `lifecycleModel` | 生命周期权威 | `managed` | `canon_projection` |
| `managedStatus` | 可管理状态 | 原 status | null |
| `projectionStatus` | Canon 投影状态 | null | `current/superseded/not_in_scope` |
| `revision` | 版本 | null | Canon revision |
| `provenance` | 来源候选、审批者/时间、修订原因 | 当前仅能提供创建/更新时间及章节关联 | changeId/sourceType/approvedBy/approvedAt/revisionReason |

### 3.1 身份与去重

- 不做跨来源自动去重。即使标题、描述、章节相同，也不能证明是同一个故事伏笔。
- 传统伏笔缺少 `factKey`；在作者明确关联之前，`logicalKey=null`。
- 若未来支持跨来源关联，必须新增显式关联记录，由作者确认两个 identity 的关系；禁止自动把传统记录迁入 Canon 或反向迁移。
- Canon 的 `factKey` 是版本链逻辑身份，不能直接拿传统表自增 ID 或文本 hash 替代。

### 3.2 状态映射

- 传统状态保持现有状态机，终态不可逆；重新使用应创建新记录。
- Canon 当前只输出投影状态：当前有效事实为 `current`，被已批准后继替代的历史事实为 `superseded`；时间边界外可标记 `not_in_scope`。
- Canon `current` 不等于传统 `planted/developing/ready` 中任意一个；不能推断作者是否已经强化、待回收、回收或废弃。
- 未来如要让 Canon 伏笔具备回收管理，应通过明确的回收事实/生命周期事件扩展 Canon 契约，而不是把传统状态直接写进 `canon_facts` 的自由文本。

## 4. 召回缺陷与本轮修复

### E8-01：120 条上限在章节时间过滤之前生效

原链路：

1. SQL 先筛选当前活动状态；
2. 按 `updatedAt DESC, id DESC` 排序；
3. 先 `limit(120)`；
4. `contextText` 才按目标章节的已批准前序章节过滤来源章节。

这会导致近期创建/更新、但来源章节晚于当前目标章节的伏笔先占用 120 个名额，之后又被上下文时间过滤丢弃；更早、但对目标章节有效的伏笔已在 SQL 截断阶段丢失。将排序改为最近更新优先并不能解决“先截断、后过滤”的错误顺序。

**修复：** `buildNovelContext` 在章节级调用时，先用已批准前序章节 ID 对 `sourceChapterId` 做 SQL 过滤，再按更新时间排序并应用 120 条上限；无前序已批准章节时返回空集合。无目标章节的全项目视图仍保留活动伏笔最近更新优先的 120 条上限。此修复保留现有排序策略，仅修正时间边界与上限的先后顺序。

### E8-02：上下文容量仍有第二层截断

传统伏笔进入 JSON 后仍受 `clip(..., 55_000)` 总字符预算约束；因此 120 条是行数上限，不代表 120 条都能完整进入模型上下文。后续应按章节相关性/状态/目标距离/更新时间做确定性排序，并在裁剪前生成纳入/排除账本；本轮不擅自改变现有模型预算或引入不透明评分。

### E8-03：无来源章节的传统伏笔

创建 API 允许 `sourceChapterId=null`。章节级上下文当前只纳入可关联到目标章节之前已批准来源章节的传统伏笔，因此无埋设章节的记录不会进入章节级上下文。这是当前时间边界策略的明确结果，不得将空来源默认为第 0 章或全局可见。产品上应要求补充埋设锚点，或由作者明确选择“全局设定/非章节伏笔”类型；本轮不擅自改动既有记录。

## 5. 后续实施顺序

1. **E8-1（本轮）**：先修复章节过滤与 120 条上限顺序。
2. **E8-2**：新增只读统一投影适配器，PlotPage/蓝图/章节上下文共享 namespaced identity 与来源字段；保留传统状态与 Canon 投影状态的语义差异。
3. **E8-3**：为统一投影建立可解释召回账本，说明每条记录的来源、故事锚点、是否入选及原因；对 55,000 字符预算采用确定性排序。
4. **E8-4**：设计显式跨来源关联和 Canon 回收事实/事件；在作者确认前不迁移、不去重、不改变任何既有状态。
5. **E8-5**：再评估历史状态审计、数据库索引和兼容迁移；迁移脚本需先有数据预检和回滚策略。

## 6. 验证与状态

- 已完成：源码静态审计、统一契约设计、E8-01 代码修改。
- 未执行：Vitest、TypeScript、lint、build、CI、数据库迁移、真实模型调用和业务测试。
- 结论：`PARTIAL_CODE_FIX / STATIC_AUDIT_COMPLETED / NOT_VERIFIED`，不得标记 VERIFIED 或 ACCEPTED。
