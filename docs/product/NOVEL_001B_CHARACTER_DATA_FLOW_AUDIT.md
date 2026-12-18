# NOVEL-001B 人物数据全链路读写审计

> 状态：源码静态审计完成；未执行测试或业务验收  
> 日期：2026-12-18  
> 分支：`fix/canon-approval-concurrency`  
> 基线：`4c80f4becc1f10713a88d146d8cc7228749bb903`  
> 范围：人物档案写入、候选生成与审批、Canon 提取/审批、生成上下文和人物 UI。

## 1. 结论摘要

当前实现已经形成两条不同的数据链：

1. **人物基础档案链**：作者手工创建/编辑，或 AI 生成候选后由作者确认；其权威数据存放在 `characters`。
2. **人物动态事实链**：章节正文提取人物状态/知识变更，作者逐项审批后形成 `canon_facts`；只有章节正文最终获批后，这些事实才会进入后续生成上下文。

`characters.knowledge` 与 `characters.state` 虽然有数据库字段、API 输入和 UI 编辑入口，但当前 `contextText()` 明确排除这两个聚合字段。它们只能视为兼容性作者备注，不是角色知识/动态状态的正式来源。

## 2. 字段级权威矩阵

| 字段/数据 | 数据表 | 写入入口 | 审批/确认 | 正式上下文 |
|---|---|---|---|---|
| name / role | characters | 手工保存、完整蓝图生成、设定候选生成 | 手工新建默认 confirmed；AI 生成 candidate；人物页单项确认或蓝图整体审批 | confirmed 人物进入 |
| goal / fear / personality / appearance | characters | 同上 | 同上 | confirmed 人物进入 |
| secret | characters | 手工保存或 AI 候选生成 | 随人物档案确认 | 进入独立“作者保密设定”分区；不得解释为角色知情 |
| knowledge / state | characters | 手工保存或 AI 候选生成 | 随人物档案状态保存；没有独立 Canon 审批语义 | **不进入**；仅保留旧字段/作者备注 |
| character_state | canon_changes → canon_facts | 章节正史提取 | Canon 逐项审批；章节正文还需单独批准 | 仅当来源章节 approved 后进入 |
| knowledge | canon_changes → canon_facts | 章节正史提取，必须绑定唯一 confirmed characterId | Canon 逐项审批；章节正文还需单独批准 | 仅当来源章节 approved 后进入，并携带 characterId |
| candidate / confirmed | characters.status | saveCharacter、生成候选、审批操作 | 作者确认；蓝图审批可批量确认 | 仅 confirmed 人物进入人物基础档案 |

## 3. 真实读写路径

### 3.1 Schema

`db/schema.ts` 的 `characters` 表包含：
`name`、`role`、`goal`、`fear`、`secret`、`personality`、`appearance`、`knowledge`、`state`、`status`、`workflowRunId`。

`canon_changes` 保存 `kind`、`characterId`、`chapterId`、`baseVersion`、`status` 等审批信息；`canon_facts` 保存已批准的事实内容，并通过 `changeId` 关联回 `canon_changes`，从而恢复角色关联。

注意：`canon_facts` 本身没有独立的 `characterId` 列，角色关联依赖 `canon_facts.changeId → canon_changes.characterId` 的 join。

### 3.2 人物写入与候选生成

- `novel.saveCharacter`：作者手工新建/编辑人物，接收全部人物字段。新建默认 `confirmed`；更新先校验人物归属和 novelId，再更新档案。
- `novel.createFromBrief` 的完整故事蓝图生成：AI 输出人物后写入 `characters`，强制状态为 `candidate`。
- `novel.generateBible`：AI 输出人物候选，写入时强制状态为 `candidate`。
- 两个 AI 生成入口均将 AI 输出的 `knowledge/state` 存入兼容字段，但这些字段不会因此获得正式 Canon 权威。

### 3.3 作者确认

- 人物页面对单个人物提供“确认为设定”操作，调用 `saveCharacter` 将状态改为 `confirmed`。
- `novel.approveBlueprint` 在事务中锁定小说、人物、规则和章节记录，检查蓝图条件后批量将 candidate 人物/规则转为 confirmed。
- 人物页面编辑表单保留当前 status；新建人物默认 confirmed。即作者手工创建与 AI 候选的默认状态不同。
- 当前没有独立的 `confirmCharacter` API；档案编辑与单项确认复用 `saveCharacter`。

### 3.4 Canon 提取、审批与正式生效

- `chapter.extractCanon` 从待审章节正文提取 `character_state`、`knowledge` 等变更。
- 对人物状态/知识变更，服务端要求 `characterName` 精确匹配一个 confirmed 人物；无法唯一匹配时 fail-closed，不写入候选。
- 写入 `canon_changes` 时把匹配到的人物 ID 写入 `characterId`。
- `chapter.reviewCanon` 对变更行加锁，单项审批通过后写入 `canon_facts`；不会把动态事实复制回 `characters.state/knowledge`。
- Canon 事实获批不等于章节正文获批。章节仍需通过独立的 `chapter.approve`；该操作要求无待审批变更。
- `buildNovelContext` 只加载来源章节状态为 approved 的 Canon facts。因此即使某条 Canon change 已审批，只要来源章节尚未正式批准，该事实也不会进入后续章节上下文。

## 4. 上下文读取规则

`api/novel-context.ts`：

1. 读取当前小说全部人物记录，但 `contextText()` 只选 `status === confirmed` 的人物。
2. 人物基础档案只序列化 `id/name/role/goal/fear/personality/appearance`。
3. `secret` 单独序列化为“作者保密设定”。
4. 注释明确 `knowledge/state` 聚合字段不作为动态状态/角色知识来源。
5. Canon facts 按目标章节之前的 approved 章节过滤；knowledge facts 从事实记录中单独投影，并携带 `characterId`。
6. 明确提示：作者秘密不代表角色知情；角色只能使用明确归属于自己的知识变更记录。

这意味着正式上下文不存在从 `characters.knowledge/state` 到角色认知/状态的隐式同步。

## 5. 页面现状

`src/pages/studio/CharactersPage.tsx`：
- 显示人物姓名、角色定位、行动目标、秘密与候选/确认状态。
- 编辑表单可以编辑 knowledge/state，但字段标签已修正为“知识备注”“状态备注”。
- 页面与表单说明明确：动态状态和角色已知信息以已批准章节正史为准；作者秘密不代表角色知情。
- 候选人物可以单项确认。

`src/pages/studio/CanonPage.tsx`：
- 将 `character_state` 显示为“人物状态”，`knowledge` 显示为“人物知识”。
- 提供“批准并写入正史”操作，和章节正文批准分离。

## 6. 已确认的边界与风险

### 已有保护

- AI 人物档案先进入 candidate，不直接成为正式人物。
- Canon 变更必须逐项审批，重复审批通过行锁和 pending 状态限制。
- 人物状态/知识变更必须关联唯一 confirmed 人物；无法解析时拒绝写入。
- Canon facts 仅从 approved 章节进入后续上下文。
- 作者 secret 与角色 knowledge 分区，避免直接泄露。

### 需要后续处理（不在 001B 中直接改动）

1. **名称绑定脆弱**：Canon 提取结果先返回 characterName，再按名称查找人物；重名时拒绝提取，改名也可能导致模型返回名称与档案不一致。后续应让提取契约使用明确人物 ID 或受约束的候选 ID 集合，并在服务端校验 ID 归属。
2. **作者备注语义仍可混淆**：字段已改名，但旧数据与生成的 knowledge/state 文本仍保留在人物档案中；后续 UI 可进一步弱化其“当前状态”呈现，或在领域迁移后拆分为明确的作者指导备注。
3. **缺少状态投影**：当前上下文把 Canon facts 作为时间序列记录输入，并未计算每个角色在指定故事时间点的“当前状态”投影。该能力属于 NOVEL-002/004。
4. **事实时间维度不足**：目前主要依赖章节顺序过滤，缺少故事内有效时间、角色获知时间、retcon/supersedes 等语义，属于 NOVEL-002/004。
5. **确认 API 耦合**：单项人物确认复用完整档案保存 API；后续可拆分为专用确认操作，降低状态迁移与档案编辑耦合，但需兼容现有前端调用。

## 7. 后续设计约束

- NOVEL-001C 不直接把作者备注双写到 Canon，也不允许直接覆盖动态状态。
- 作者修订正式状态必须产生来源明确、可审批、可追溯的 Canon 修订候选；正式版本/替代关系由 NOVEL-002 契约定义。
- NOVEL-004 负责角色知道/未知/误解/怀疑/遗忘、获知方式、故事时间与 POV 范围。
- NOVEL-005 负责可解释上下文快照与分区预算。
- 在 NOVEL-002/004 契约落地前，不新增对 `characters.knowledge/state` 的正式上下文注入。

## 8. 验证边界

- 已核对：`db/schema.ts`、`api/novel-router.ts`、`api/novel-context.ts`、`api/chapter-router.ts`、`CharactersPage.tsx`、`CanonPage.tsx`。
- 本文是源码静态审计，不代表运行时验证。
- 未运行 lint、TypeScript、Vitest、build、数据库迁移、真实模型调用、浏览器检查或端到端业务测试。
- 未修改业务 API、Schema、数据库数据或 Canon 审批逻辑。


## 9. NOVEL-001B 后续修复：Canon 人物 ID 绑定

2026-12-18 在 `api/chapter-router.ts` 中修正了本审计发现的名称绑定脆弱点：
- 原提取结构要求模型返回 `characterName`，服务端再按名称精确匹配 confirmed 人物；重名会拒绝，名称改写/差异也会导致无法绑定。
- 新结构要求模型直接返回数字 `characterId`；提示词只允许使用上下文中已确认人物列表的 ID。
- 服务端使用 confirmed ID 集合验证：`character_state`/`knowledge` 必须绑定有效 confirmed ID；其他 Canon 类型必须为 null。
- 写入 `canon_changes.characterId` 时直接使用经校验 ID，不再二次按名称查找。
- 提取 Schema 与绑定校验放入 `api/chapter-contract.ts`，并补充对应 Vitest 用例；本轮没有执行测试。
- 该改动只改变模型提取契约与服务端绑定校验，不修改数据库结构、历史数据或审批状态机。
