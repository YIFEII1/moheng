# NOVEL-001 人物静态档案与动态状态边界契约

> 状态：V1 领域契约  
> 日期：2026-12-18  
> 基线：fix/canon-approval-concurrency  
> 目的：统一人物档案字段与章节级 Canon 状态事实的权威边界；本契约不直接要求新增表。

## 1. 当前源码事实

- `characters` 包含 name、role、goal、fear、secret、personality、appearance、knowledge、state、status。
- `novel.saveCharacter` 允许作者创建/更新全部字段。
- `generateBible` 将 AI 生成人物候选写入 characters，状态为 candidate。
- `buildNovelContext` 仅将 confirmed 人物的 id/name/role/goal/fear/personality/appearance 作为人物基础档案。
- 同一上下文将 secret 单独放入“作者保密设定”。
- `knowledge` 和 `state` 字段没有进入 contextText；代码注释明确动态状态和知识只通过章节级 Canon facts 表达。
- Canon change 的 kind 包含 character_state、knowledge，且可关联 characterId；审批后成为 canon_facts。
- 人物页面当前把 knowledge/state 描述为“当前知道什么/当前状态”，容易使作者误以为保存后会直接影响 AI 当前上下文。

## 2. 权威数据分类

| 分类 | 对应字段/来源 | 权威性 | 写入方式 | 是否默认进入生成上下文 |
|---|---|---|---|---|
| 身份档案 | name、role | 作者确认后权威 | 人物档案编辑/候选审批 | 是 |
| 稳定人物设定 | goal、fear、personality、appearance | 作者确认后权威；允许作者修订 | 人物档案编辑/候选审批 | 是 |
| 作者保密设定 | secret | 作者设定，不等于角色认知 | 人物档案编辑/候选审批 | 是，但必须显式标注为作者专属 |
| 作者补充备注 | 现有 knowledge、state 暂存字段 | 非动态事实权威；不得覆盖 Canon | 仅作为旧版兼容与作者整理备注 | 否，除非未来明确改造为有标识的作者指导备注 |
| 正式人物动态状态 | 已批准章节产生的 character_state Canon facts | 动态状态权威来源 | 章节提取候选 → 作者逐项审批 → Canon fact | 是，按故事时间/章节边界过滤 |
| 角色认知 | 已批准章节产生的 knowledge Canon facts | 角色认知权威来源 | 章节提取候选 → 指定 characterId → 作者审批 | 是，仅对对应角色可见；不得全局传播 |
| AI 推断 | 模型输出、审校结论 | 非权威 | 只能形成候选/发现 | 否，作者确认前不得当作事实 |

## 3. 核心不变量

1. 人物档案中的稳定设定与人物在故事中随时间变化的状态必须分离。
2. 作者秘密不是角色知识；角色不得因秘密存在于人物档案就自动知情。
3. knowledge/state 聚合字段不覆盖章节 Canon facts；不能在上下文中把两者混合成“当前状态”。
4. 未批准章节、未批准 Canon change、AI 生成候选不得改变正式人物状态或角色认知。
5. 角色知识必须绑定明确角色；无法解析唯一角色的知识变更不得自动批准。
6. 任何作者主动修正正式动态状态，都必须形成可追溯修订记录，后续由 NOVEL-002 Canon 生命周期承接。
7. 旧 knowledge/state 字段暂不删除、不迁移、不批量重写，避免数据丢失。

## 4. UI 契约

- 人物档案主区使用“稳定设定”语义：身份、目标、恐惧、性格、外貌。
- secret 明确标记“作者保密设定，不代表角色知情”。
- 现有 knowledge/state 编辑字段在正式结构化角色知识模型落地前，应标注为“作者补充备注（不直接作为当前正史状态/角色已知信息）”。
- 页面说明必须明确：正式动态状态与角色认知来自已批准章节的 Canon 事实。
- 不得暗示保存 knowledge/state 备注会更新角色的正式当前状态。
- 后续 UI 应分别展示“作者备注”和“正史状态时间线”，不得把备注直接写入 Canon。

## 5. 上下文契约

生成上下文按以下顺序组织：
1. 已确认人物稳定档案；
2. 作者保密设定（独立分区，明确只供作者/编剧参考）；
3. 截至目标章节之前已批准的 character_state facts；
4. 截至目标章节之前已批准、且 characterId 匹配当前 POV/角色的 knowledge facts；
5. 其他正式 Canon、世界规则、事件和伏笔。

当前实现已经有章节顺序过滤和 secret 分区，但仍缺少：
- 明确结构化的角色状态投影；
- 知识事实的知道/怀疑/误解/未知/遗忘语义；
- 故事发生时间与角色获知时间；
- 可解释纳入/排除原因；
- ContextSnapshot。

这些留给 NOVEL-002、NOVEL-004、NOVEL-005，不在本任务中越界实现。

## 6. 本任务实施范围

本轮先做低风险、可验证的语义修正：
- 修正人物页面标题、说明和字段标签，明确旧 knowledge/state 字段是作者补充备注，不是正式动态状态。
- 保留字段、API 和数据库结构，确保旧数据兼容。
- 增加/完善本契约文档。
- 不新增数据库表、不迁移旧数据、不改变 Canon 审批行为。

后续实施步骤：
1. NOVEL-001A：UI 语义纠正（已提交，尚未运行静态检查）。
2. NOVEL-001B：全链路读写审计已完成，见 `NOVEL_001B_CHARACTER_DATA_FLOW_AUDIT.md`。
3. NOVEL-001C：作者修订正式人物状态契约已完成，见 `NOVEL_001C_AUTHOR_CANON_REVISION_CONTRACT.md`；具体实现依赖 NOVEL-002 的 Canon 版本/来源模型。
4. NOVEL-001 整体仍需对 001A 做约定验证，并确认后续迁移兼容性；随后转入 NOVEL-002。

## 7. 验收条件

- 人物页面不再声称旧 knowledge/state 字段会直接成为当前上下文。
- 作者能区分稳定设定、作者秘密、补充备注、正式动态状态和角色认知。
- 现有数据库字段及历史数据保持不变。
- 上下文的“未审批不得生效”与“角色知识按角色隔离”原则不被破坏。
- 变更经适用的静态检查/组件测试验证；若用户要求不做实际业务测试，必须明确未做端到端验收。
