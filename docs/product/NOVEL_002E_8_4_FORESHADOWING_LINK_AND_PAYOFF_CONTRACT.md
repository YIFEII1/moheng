# NOVEL-002E-8 E8-4：跨来源伏笔关联与 Canon 回收事件契约

> 日期：2026-12-31  
> 分支：`fix/canon-approval-concurrency`  
> 状态：`SCHEMA_IMPLEMENTED / API_UI_PENDING / NOT_VERIFIED`

## 1. 目标与非目标

E8-4 为传统 `foreshadowings` 与作者 Canon `canon_facts.kind=foreshadowing` 建立作者显式确认的关联，并为 Canon 伏笔补充可追溯的实际回收语义。

本任务不合并两张权威表，不自动迁移历史记录，不按标题/描述/hash 猜测同一性，不改变既有传统伏笔状态机，也不将 Canon 的时间有效区间解释为回收状态。

## 2. 三层身份

- **传统记录身份**：`legacy:<foreshadowings.id>`，不可变。
- **Canon 版本身份**：`canon:<canon_facts.id>`，指向某个具体事实版本。
- **Canon 逻辑身份**：`factKey`，跨 Retcon 修订保持稳定；revision 和 fact ID 逐版本变化。

跨来源关系必须显式持久化，关联记录同时保存 legacy record ID、Canon logical key 和作者确认时选定的 Canon fact ID。后续同一 factKey 的已批准修订仍属于同一逻辑伏笔，但必须通过版本链确定当前事实版本，不能把旧 fact ID 改写成新 ID。

## 3. 显式关联约束

建议新增独立关联表（不在任一权威实体表上增加隐式外键字段）：

- 归属字段：`novelId`、`userId`。
- 端点：`legacyForeshadowingId`、`canonFactId`、`canonFactKey`。
- 状态：`active` / `revoked`。
- 审计：`linkedAt`、`linkedBy`、`revokedAt`、`revokedBy`、`reason`。
- 唯一性：一个传统记录最多一个 active Canon 逻辑关联；一个 Canon logical key 最多关联一个 active 传统记录。历史撤销记录保留，不通过物理删除解除关联。
- 服务端校验：两个端点必须属于同一 novel/user；传统端必须存在；Canon 端必须是已批准、当前可解析的 foreshadowing 事实，且 factKey 与选定版本一致。拒绝跨项目、跨用户、非伏笔 kind、未批准事实和断裂/分叉版本链。
- 关联动作必须由作者明确触发并记录操作者、时间和原因。没有显式关联时两个对象仍独立展示。

关联只影响管理视图的聚合与导航，不改变任一端点的生命周期权威。管理视图可将关联双方折叠为一个逻辑展示组，但必须保留两端 identity、来源和各自状态；解除关联后恢复独立展示。

## 4. Canon 回收事件模型

Canon 伏笔回收是独立于 Canon 事实有效区间的生命周期事实。建议新增 append-only 事件表：

- 归属：`novelId`、`userId`、`canonFactKey`。
- 证据版本：`canonFactId`（事件依据的具体已批准版本）。
- 事件：`eventType`（至少 `payoff_recorded`、`payoff_retracted`、`abandoned`）。
- 故事锚点：可空 `chapterId` 与不可变 `chapterNumberSnapshot`；作者来源 Canon 不强制伪造章节 ID。
- 说明：`note`、`createdAt`、`createdBy`。
- 修订关系：可空 `supersedesEventId`，用于追加式更正/撤回，不更新或删除旧事件。

投影规则：

1. 只有已批准的事件才能进入当前 Canon 回收投影；事件引用的 fact 必须属于同一 novel/user、kind 为 foreshadowing，且其 factKey 一致。
2. `payoff_recorded` 记录实际回收；其故事章节锚点是回收时间，不能从 `validUntil` 推导。
3. `payoff_retracted` 通过 supersedes 指向被撤销的回收事件；旧事件保留在历史时间线，但不再作为当前有效回收。
4. Retcon 替代伏笔内容本身，不自动撤销实际回收。只有作者明确提交并审批回收撤销事件，当前回收状态才改变。
5. 事件修订链必须唯一、无环、同一 logical key，且每个 superseded event 最多一个有效后继；缺失、分叉、跨 key 或跨项目引用均 fail closed。
6. 当前有效事件投影与完整事件历史分开返回；历史事件不得因当前状态变化而丢失。

## 5. 与传统生命周期的边界

传统记录继续由 `foreshadowings.status`、`payoffChapterId`、`payoffCondition` 和 `payoffNote` 管理。E8-4 不将其状态镜像写入 Canon，也不在未完成数据回填前把传统 paid_off 映射成 Canon payoff event。

关联后：

- 传统状态仍由传统表权威维护；
- Canon payoff 仍由 Canon 事件权威维护；
- 两端状态不一致时展示差异，不自动同步；
- 如作者希望统一状态，必须分别提交相应领域操作并记录来源。

## 6. 查询与管理投影

统一伏笔投影增加可选关联摘要：关联 ID、另一端 identity、Canon logical key、关联状态和作者确认信息。不得用逻辑组 identity 覆盖原始 identity。

同一逻辑组的默认列表只折叠显示一次，但详情中同时展示传统记录和 Canon 当前版本/历史版本；未关联记录不折叠。模型上下文是否注入两端仍由既有 12,000 字符预算和来源策略决定，管理视图的折叠不能改变模型上下文召回账本。

Canon 回收投影至少区分 `unresolved`、`paid_off`、`payoff_retracted`、`abandoned`、`integrity_error`；不能把 Retcon 的 `superseded` 直接映射为 `paid_off`。

## 7. 迁移与兼容策略

- 只允许新增表和索引；不删除、不重命名、不回填推测性关联。
- 历史记录默认无关联、无 Canon payoff event。
- 迁移前检查新表名冲突、现有端点孤儿、novel/user 归属不一致，以及唯一约束是否会因历史数据产生冲突。
- 所有新关联和事件写入先通过服务端事务校验；写入必须校验当前用户、小说归属、Canon 审批状态和版本链完整性。
- 回滚优先采用应用停用新增能力；不删除已经产生的审计数据。数据库回滚脚本不得级联删除用户关联/事件历史。
- 本阶段不执行数据库迁移。

## 8. 实施拆分与验收

- **E8-4A**：已新增 `foreshadowing_links`、`canon_foreshadowing_events` schema、0014 加法迁移和 migration journal；迁移未执行。MySQL active-only 唯一约束由后续 API 在 novel 行锁内串行校验。
- **E8-4B**：关联/解除关联 API，事务内校验端点归属、Canon 版本链与唯一性。
- **E8-4C**：Canon payoff event 写入/撤回 API，追加式修订和 fail-closed 投影。
- **E8-4D**：管理投影折叠、详情双端展示和差异提示；不改写模型上下文语义。
- **E8-4E**：单元/数据库集成测试覆盖重复关联、并发竞争、跨项目引用、未审批事实、Retcon 后事件保留、事件撤回、分叉/循环/孤儿和历史兼容。

验收前必须证明：作者未确认时无自动关联；重复请求幂等；两个端点的权威状态不互相覆盖；Retcon 不会静默删除 payoff；撤回后历史仍可审计；非法链路 fail closed。

## 9. 验证状态

领域契约已提交；E8-4A schema/迁移/journal 已提交。关联 API、payoff 事件 API/审批投影、管理 UI 和测试仍待实施。Vitest、TypeScript、lint、build、CI、数据库迁移和业务验收均未执行；不得标记 VERIFIED 或 ACCEPTED。
