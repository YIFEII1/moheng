# 墨衡工作台完整优化计划与执行进度

> 仓库：`YIFEII1/moheng`  
> 执行分支：`fix/canon-approval-concurrency`  
> 基线提交：`3ca68cac24ee6113e3b4139a3450904bd13cd3d8`  
> 默认分支：`main`（本计划明确禁止直接修改）  
> 建立日期：2026-12-16  
> 状态约定：`TODO` 待处理、`IN_PROGRESS` 处理中、`BLOCKED` 阻塞、`DONE` 已完成并已提交推送、`VERIFY_REQUIRED` 代码已改但验证未完成。

---

## 1. 执行规则

1. 所有代码和文档变更仅提交到 `fix/canon-approval-concurrency`，不得向 `main` 推送或合并。
2. 按任务编号顺序逐项执行。每个任务尽量保持一个独立、可回滚的提交。
3. 每个任务完成前必须：
   - 更新本文件中的任务状态、验证结果、commit SHA 和提交链接；
   - 运行与改动相关的测试、类型检查或构建；
   - 检查 diff，确认没有意外修改；
   - 将代码与本进度文件一起提交并推送到指定分支。
4. 只有远程分支更新成功，且验证结果如实记录后，任务才能标记为 `DONE`。
5. 若当前执行环境不能运行测试，必须标记 `VERIFY_REQUIRED`，说明未执行的验证，不得伪称通过。
6. 不为了追求任务数量而大规模重构。优先修复数据正确性，再扩展功能。
7. 数据库迁移必须可重复部署、有明确回滚/兼容策略；破坏性迁移必须拆分为兼容迁移和后续清理。
8. 对并发控制同时考虑事务锁、乐观版本、worker 所有权、租约过期、fencing token 和幂等性；不能只依赖前端按钮禁用。

## 2. 总体目标与验收口径

将当前工作台从“可创建 AI 任务并保存结果”提升为可靠的长篇创作生产系统：

- **数据正确**：章节正文、版本、Canon、角色状态、伏笔、审批状态一致且可追溯。
- **并发安全**：多个请求、多个 worker、重复提交、租约过期和进程崩溃不会覆盖新数据或提交过期结果。
- **故障可恢复**：任务可恢复、取消、重试；业务资源预留可释放；中间产物可追溯。
- **Canon 可治理**：候选事实与正式正史分离；修订、冲突、追溯、重建和回滚有明确流程。
- **记忆可信**：上下文有来源、有时间边界、有重要性排序；区分事实、推断、研究材料和作者秘密。
- **Agent 可观察**：能看见每个 Agent/步骤的状态、输入输出、依赖、耗时、模型、token、重试和错误。
- **产品可扩展**：长篇数据分页加载，多项目隔离，工作流和产物可复用。
- **工程可交付**：自动化测试、CI、迁移验证和部署检查形成持续门禁。

## 3. 任务总览

| ID | 优先级 | 任务 | 状态 | 依赖 |
|---|---|---|---|---|
| DOC-001 | P0 | 建立本优化计划与进度台账 | DONE | 无 |
| AUDIT-001 | P0 | 产品能力全景盘点与未来优化任务图 | DONE | DOC-001 |
| SAFE-001 | P0 | Canon 提取最终提交增加 worker/lease/fencing 所有权校验 | VERIFY_REQUIRED | DOC-001 |
| SAFE-002 | P0 | Canon 提取资源预留与崩溃恢复闭环 | VERIFY_REQUIRED | SAFE-001 |
| SAFE-003 | P0 | Blueprint 审批改为事务内读取、校验和状态迁移 | VERIFY_REQUIRED | 无 |
| SAFE-004 | P0 | 统一所有 AI workflow 的 worker 所有权与租约语义 | IN_PROGRESS | SAFE-001 |
| DB-001 | P0 | 梳理并补齐关键唯一约束、外键和索引 | IN_PROGRESS | 数据审计 |
| DB-002 | P0 | 章节/候选/Canon 写入幂等键与乐观并发控制 | TODO | DB-001 |
| DBI-008 | P0 | 视觉资产对象存储与数据库文件元数据补偿清理 | IN_PROGRESS | DB-003 |
| TEST-001 | P0 | 补齐 workflow、Canon、审批、恢复的数据库集成与并发测试 | IN_PROGRESS | SAFE-001~004 |
| CI-001 | P0 | 建立 GitHub Actions：安装、lint/typecheck、test、build、MySQL migration smoke test | VERIFY_REQUIRED | TEST-001 |
| SAFE-005 | P0 | 项目级数据隔离审计（所有读写、后台任务和关联查询） | TODO | TEST-001 |
| CANON-001 | P1 | 建立 Canon 版本与事实生命周期模型 | TODO | DB-001 |
| CANON-002 | P1 | 建立 retcon/事实修订影响分析、审批、替代和重建流程 | TODO | CANON-001 |
| CANON-003 | P1 | 角色知识边界、角色状态、物品状态和时间线统一建模 | TODO | CANON-001 |
| MEMORY-001 | P1 | 分层长期记忆：权威 Canon、动态状态、长期检索、短期任务上下文 | TODO | CANON-001 |
| MEMORY-002 | P1 | Context Pack 可解释：来源、纳入原因、时间范围、冲突和遗漏 | TODO | MEMORY-001 |
| MEMORY-003 | P1 | 重要性/时效性/相关性联合排序，避免固定截断丢失长期伏笔 | TODO | MEMORY-002 |
| QUALITY-001 | P1 | 确定性规则与模型评审分层，形成质量门禁 | TODO | CANON-003 |
| QUALITY-002 | P1 | 修改后强制重跑受影响检查，输出可定位的问题 | TODO | QUALITY-001 |
| WORKFLOW-001 | P1 | 持久化 workflow steps、agent executions 和 artifacts | TODO | SAFE-004 |
| WORKFLOW-002 | P1 | 任务依赖 DAG、暂停/恢复/取消/重试与检查点 | TODO | WORKFLOW-001 |
| WORKFLOW-003 | P1 | 执行事件流、审计日志、成本与 token 统计 | TODO | WORKFLOW-001 |
| UI-001 | P1 | 任务工作台升级为多 Agent 实时执行视图 | TODO | WORKFLOW-001 |
| UI-002 | P1 | 拆分章节页面中的编辑、候选、版本、提取和审批子模块 | TODO | 无 |
| PERF-001 | P1 | 小说详情接口拆分，章节/版本/候选/事件分页和按需加载 | TODO | 无 |
| PERF-002 | P1 | 大型小说列表、Canon、伏笔、素材查询增加分页与索引 | TODO | DB-001 |
| RESEARCH-001 | P1 | 研究资料、创作简报、AI 推断和正式 Canon 明确分层 | TODO | CANON-001 |
| OPS-001 | P2 | 数据库备份、恢复演练和项目级导出/导入 | TODO | DB-001 |
| OPS-002 | P2 | 全书一致性审计、问题定位、修复建议和修复审批 | TODO | QUALITY-002 |
| OPS-003 | P2 | 工作流模板、Agent 角色配置和模型策略可复用 | TODO | WORKFLOW-002 |
| PRODUCT-001 | P2 | 多小说项目管理、批量生产与任务队列体验 | TODO | UI-001 |
| PRODUCT-002 | P2 | 章节/全书导出、版本比较、审阅报告和发布前检查 | TODO | QUALITY-002 |
| DOC-002 | P2 | 更新架构文档、运行手册、数据字典和故障排查手册 | TODO | 主要 P0/P1 完成 |

## 4. 任务定义与验收标准

### P0：数据正确性与工程底座

#### SAFE-001 — Canon 提取最终提交的 worker 所有权校验
- 风险：提取任务的 worker 租约失效或任务已被恢复逻辑判失败后，旧 worker 仍可能在模型响应返回时写入 Canon。
- 工作项：
  - 定位 Canon 提取启动、运行和最终提交的完整事务链。
  - 最终提交事务中锁定 workflow run，校验状态仍为 running。
  - 校验 workerId、lease 到期时间和 fencing/version token 与当前持有者一致。
  - 校验章节版本未变化、提取预留仍属于当前 run。
  - 所有校验与 Canon 变更在同一事务中完成；任一校验失败则整体回滚。
  - 对过期 worker 返回可识别的冲突/失效错误，不写入任何事实或审批状态。
- 验收：旧 worker 模拟延迟返回时不能提交；当前 worker 可正常提交；章节版本冲突时无部分写入；覆盖并发测试。

#### SAFE-002 — 资源预留与故障恢复
- 工作项：
  - 为章节提取预留记录明确 runId、workerId、章节版本、租约截止时间。
  - 任务失败、取消、超时和进程重启时，恢复器仅释放自己有权释放的预留。
  - 释放操作使用 compare-and-set/所有权校验，禁止旧恢复器释放新 worker 的预留。
  - 章节审批必须检查提取预留和待处理变更，不能绕过未完成的 Canon 提取。
- 验收：模拟进程崩溃、租约过期、任务重试和新旧 worker 交错，章节不会永久卡死，也不会越过 Canon 审批。

#### SAFE-004 — Workflow 所有权统一
- 状态：IN_PROGRESS
- 修改：心跳续租同时匹配 runId、running、workerId 和尚未过期的 lease；续租后重新确认数据库中仍由当前 worker 持有有效租约，失去所有权后停止本地 heartbeat；增加进程内重入保护，避免长时间 DB 请求导致并发心跳。章节预留租约仅在确认 run 仍由当前 worker 持有有效租约后同步。
- `finishRun` / `failRun` 必须提供 workerId，且只允许持有未过期租约的 worker 完成或失败任务；删除会丢失 worker 身份的 legacy `startRun` 包装器。章节、小说、研究和视觉路由调用签名已同步更新。
- 尚未完成：单调 fencing token 的 schema/迁移及全链路校验；取消语义统一、所有业务写入的 lease/fencing 最终校验和数据库并发测试。
- 验证结果：静态检查确认四类业务路由不再使用旧 failRun 参数，legacy `startRun` 不再存在；未执行 TypeScript/Vitest/数据库竞争测试。
- Commit：`0846bf0e96e15258c469d4aa57c1f6bd9cbd0202`（心跳租约与结束接口所有权约束）；`8b16a59d437acaf476368d88b31b25cb394729ef`（业务路由签名同步）。

### SAFE-003 — Blueprint 审批事务化
- 工作项：把审批前置查询、版本检查、必需字段检查、状态迁移放入同一事务；锁定小说/蓝图记录；引入 expectedVersion；重复审批具有幂等语义。
- 验收：并发编辑与审批只能有一个合法结果；过期页面不能覆盖新版本；重复请求不会重复推进状态。

#### SAFE-004 — Workflow 所有权统一
- 工作项：审计所有 AI 执行入口，统一 start/claim/heartbeat/complete/fail/cancel；识别仍使用 legacy startRun 的入口；补齐 lease、attempt、fencing、取消检查和幂等提交。
- 验收：所有后台 AI 任务都有明确 owner 和可恢复状态；不存在绕过所有权校验的写入路径。

#### DB-001/002 — 数据约束与幂等
- 工作项：盘点 schema 与真实写入路径；评估章节序号、章节版本、Canon change/fact、workflow step、幂等键等唯一约束；补齐索引；迁移前检测并处理历史重复数据。
- 验收：数据库约束与应用层校验一致；并发重复写入只能产生一份有效记录；迁移在空库和已有数据上均可执行。

#### TEST-001 / CI-001 — 测试和持续集成
- 工作项：新增 router 集成测试、真实事务测试、并发竞争测试、租约恢复测试、项目隔离测试；配置 GitHub Actions。
- 验收：PR/分支提交自动执行安装、静态检查、测试和构建；失败门禁可见；测试不依赖线上生产数据。

#### SAFE-005 — 项目隔离
- 工作项：逐个检查以 novelId/projectId 为边界的 API、关联表查询、后台 worker、文件产物和缓存 key；确保授权主体和资源归属在服务端校验。
- 验收：跨项目 ID 替换、关联资源越权、后台任务串项目等测试全部失败关闭。

### P1：长篇创作核心能力

#### CANON-001/002/003 — 正史与世界状态
- Canon 事实需要生命周期：有效章节区间、记录时间、替代事实、来源、审批者和版本。
- 修订事实不覆盖历史；通过 supersede/retcon 建立可追溯变更链。
- retcon 前生成影响分析，列出受影响章节、角色状态、伏笔、时间线和下游记忆；作者审批后再重建派生数据。
- 区分客观事实、角色已知信息、角色错误认知、作者秘密和 AI 推断。
- 验收：能够查询任一章节时间点的有效正史；修订可追溯、可重建；角色不会使用尚未获知的信息。

#### MEMORY-001/002/003 — 分层记忆与上下文组装
- L1：权威 Canon；L2：角色/关系/物品/时间线动态状态；L3：长期语义检索；L4：当前任务短期上下文。
- Context Pack 必须显示事实来源、来源章节、有效时间、纳入原因、可信度、冲突和被排除的重要内容。
- 采用重要性、任务相关性、时效性、置信度和多样性排序，不以固定数量截断作为唯一策略。
- 验收：旧伏笔和长期约束不会因近期内容过多而静默丢失；模型输入可解释、可复现。

#### QUALITY-001/002 — 质量门禁
- 确定性检查负责硬约束：章节结构、时间线、人物位置、已知信息、设定冲突、字数和格式。
- 模型评审负责软质量：文风、节奏、人物动机、情节张力和可读性。
- 质量问题必须关联章节版本和证据位置；修改后对受影响检查重新执行。
- 验收：旧版本评审结果不会错误覆盖新版本；硬规则和主观建议分开展示。

#### WORKFLOW-001/002/003 — Agent 执行模型
- 持久化步骤、Agent 执行、依赖、输入输出快照、模型配置、token/成本、重试、耗时和产物引用。
- 支持 DAG、暂停、恢复、取消、重试和检查点；每次执行具有独立 runId 和 artifact namespace。
- 验收：刷新页面或服务重启后可恢复任务全貌；失败可定位到具体步骤；重试不覆盖历史产物。

#### UI-001/002 — 工作台交互
- 任务中心展示 Agent、步骤、依赖关系、状态、输入输出、耗时、模型、token、重试、错误和人工审批点。
- 章节页面拆分为职责明确的组件，避免单一页面承担所有编辑与审批逻辑。
- 验收：执行过程可观察；任务状态与服务端一致；长任务无需依赖前端页面常驻。

#### PERF-001/002 — 长篇数据性能
- 小说详情接口只返回摘要和分页数据；章节正文、版本正文、候选正文按需读取。
- 对章节、Canon、伏笔、事件、版本和素材提供分页/游标查询与合适索引。
- 验收：数据量增长时首屏响应和 payload 不随全书正文线性膨胀；分页结果稳定且项目隔离正确。

#### RESEARCH-001 — 研究与 Canon 边界
- 为资料、研究结论、创作简报、作者确认设定、AI 推断和正式 Canon 建立明确来源类型和审批状态。
- 未经作者确认的研究材料和 AI 推断不得直接成为正式正史。
- 验收：每条正式 Canon 都能追溯到来源和审批记录。

### P2：运维与产品化
- 建立备份恢复演练，不把章节快照误当成全项目备份。
- 提供全书一致性审计、影响范围分析和人工确认的修复流程。
- 支持可复用工作流模板、Agent 配置和模型策略。
- 支持多项目批量生产、导出、版本比较和发布前报告。
- 验收：文档、操作手册、恢复演练和产品验收用例齐备。

## 5. 执行进度

### DOC-001 — 建立优化计划与进度台账
- 状态：DONE
- 结果：本文件已创建，作为后续任务唯一进度台账。
- 基线分支：`fix/canon-approval-concurrency`
- 基线 HEAD：`3ca68cac24ee6113e3b4139a3450904bd13cd3d8`
- 验证：确认分支存在且基线 HEAD 与预期一致；本任务仅新增计划文档。
- Commit：`c0bcec051132b56e258264ef705aacb59aa29c11`。
- 推送：GitHub 分支提交成功（`fix/canon-approval-concurrency`）。

### SAFE-001 — Canon 提取最终提交的 worker 所有权校验
- 状态：VERIFY_REQUIRED
- 发现：最终提交路径原先只校验章节 review 状态与版本，没有重新确认 workflow run 仍由当前 worker 持有且租约有效。
- 修改：模型调用返回后的最终事务先锁定并校验 workflow run 的 id、running 状态、workerId 和未过期 lease，再锁定章节并写入摘要、版本和 Canon 变更；任务完成状态更新也增加有效租约条件。提取启动预留阶段同样要求租约有效。
- 验证结果：源码变更已完成并完成静态锚点检查；当前环境不能运行 TypeScript、Vitest、数据库并发测试或构建，故未标记 DONE。
- 风险说明：当前 schema 没有独立 fencingToken 字段，本次以随机 workerId、run 状态和 lease 截止时间做所有权校验；独立单调 fencing token 纳入 SAFE-004。
- Commit：`d0326cc0e96d74f685277a64239aab55f9c2252f`。

### SAFE-002 — 资源预留与故障恢复
- 状态：VERIFY_REQUIRED
- 修改：章节增加 runId、workerId、预留章节版本、租约截止时间和预留前状态；提取启动时原子建立预留，成功后清除预留但保留 review 状态；异常捕获时只释放仍归属当前 run/worker/章节版本的预留；定时/启动恢复器在事务内先锁定过期 run，再按 runId + workerId 精确恢复章节原状态并清理预留；章节正文审批拒绝存在预留的章节。
- 迁移：`0004_chapter_extraction_reservations.sql`。
- 验证结果：源码锚点检查待完成；尚未运行数据库迁移、类型检查和并发测试。
- Commit：`8689f6144132cc699eacace0c85909d2e118e487`（核心实现）；`c5253c808b451696f3b371f83c6e911e85c9b9fc`（租约同步与清理补丁）。

### SAFE-003 — Blueprint 审批事务化
- 状态：VERIFY_REQUIRED
- 修改：审批输入携带页面读取的 `expectedUpdatedAt`；事务内锁定并重新读取小说、人物、世界规则、章节和学习简报，重新计算审批前置条件，再统一确认候选档案、研究结论、小说状态和关联 workflow；过期版本返回 CONFLICT。创作定位编辑接口同步采用 `expectedUpdatedAt` + 行锁 + 事务，避免旧表单覆盖并发更新。
- UI：总审批和创作定位保存均提交当前小说版本时间戳；版本冲突提示用户刷新后重试。
- 验证结果：源码静态锚点检查待完成；尚未执行 TypeScript、Vitest、数据库事务并发测试或构建。
- Commit：`2db189213a375e57845015ab1e3deaada3ded6b3`。

| 2026-12-16 | SAFE-004 执行权底层 | `0846bf0e96e15258c469d4aa57c1f6bd9cbd0202` | 心跳续租校验有效租约；结束/失败操作强制 worker 身份；移除旧 startRun 包装器 | 静态检查；运行测试待补 |
| 2026-12-16 | SAFE-004 路由兼容 | `8b16a59d437acaf476368d88b31b25cb394729ef` | 更新章节、小说、研究、视觉路由的 failRun 参数顺序 | 静态检查；运行测试待补 |
| 2026-12-16 | SAFE-004 进度 | `07626feb65bf80ebe4ecb3821d1a8f71e240d4f0` | 记录执行权修复范围、未完成项和验证状态 | 远程文件核对 |

## 6. 每次提交记录

| 日期 | 任务 | Commit | 说明 | 验证 |
|---|---|---|---|---|
| 2026-12-16 | DOC-001 | `c0bcec051132b56e258264ef705aacb59aa29c11` | 创建完整优化计划与进度台账 | 分支/基线确认 |
| 2026-12-16 | SAFE-001 | `d0326cc0e96d74f685277a64239aab55f9c2252f` | Canon 提取最终提交增加 worker/lease 所有权复核 | 静态检查；运行测试待补 |
| 2026-12-16 | SAFE-002 | `8689f6144132cc699eacace0c85909d2e118e487` | 章节预留字段、恢复事务、审批保护及迁移 | 静态检查；运行测试待补 |
| 2026-12-16 | SAFE-002 补丁 | `c5253c808b451696f3b371f83c6e911e85c9b9fc` | 心跳同步章节预留租约；移除无用查询 | 源码静态检查；运行测试待补 |
| 2026-12-16 | SAFE-003 | `2db189213a375e57845015ab1e3deaada3ded6b3` | Blueprint 审批与创作定位编辑增加版本检查和事务锁 | 源码锚点检查；运行测试待补 |
| 2026-12-16 | SAFE-003 进度 | `feec58e52a7b581df9e56285152257b96fde1a35` | 更新 SAFE-003 任务状态与实现说明 | 远程文件核对 |

## 7. 风险与决策记录

| 日期 | 风险/决策 | 处理方式 |
|---|---|---|
| 2026-12-16 | 当前分支缺少强制状态检查，且未发现 GitHub Actions workflow | 将 CI-001 纳入 P0；在 CI 建立前，逐项记录本地可执行的验证结果 |
| 2026-12-16 | 不能将“任务记录持久化”误认为“具备完整 Agent 调度器” | 先完成正确性与恢复，再逐步引入 step/agent/artifact 模型 |
| 2026-12-16 | Canon 事实修订可能影响历史章节和长期记忆 | 使用版本化事实和显式 retcon，不做覆盖式更新 |

---

**更新要求：每完成一个任务，必须先验证，再更新本文件，最后将任务代码与进度更新一起提交并推送。**


### SAFE-004 — 迁移链路修复（2026-12-16）
- 状态：VERIFY_REQUIRED（迁移文件已改为幂等并登记，仍需在 MySQL 环境执行迁移验证）
- 修复：将 `0004_chapter_extraction_reservations.sql` 登记为 Drizzle journal idx=4；迁移逐列检查 `INFORMATION_SCHEMA.COLUMNS`，逐索引检查 `INFORMATION_SCHEMA.STATISTICS`，仅在缺失时执行 ALTER。已通过手工 SQL 或 `db:push` 创建字段/索引的环境可跳过已存在对象，避免重复 ADD COLUMN/KEY。
- 部署注意：迁移仍需在目标 MySQL 数据库执行；本轮没有数据库连接，不能宣称生产结构已同步。若存在同名但定义不一致的列/索引，当前迁移只检查存在性，不会自动修正定义，需另行人工核查。
- 原风险：此前 0004 未登记，标准 `db:migrate` 不会执行；此问题在仓库迁移元数据层已修复。
- 下一步：执行迁移 smoke test 后新增 `workflow_runs.fencingToken` 与 `chapters.reservationFencingToken`，贯穿 claim、heartbeat、finish/fail、Canon 提交和恢复器。
- 验证：仅完成 SQL/journal 静态一致性检查；未运行 MySQL、TypeScript、Vitest 或 build。


### SAFE-004 — fencing token 数据结构（2026-12-16）
- 状态：IN_PROGRESS
- 已增加 `workflow_runs.fencingToken`（无符号单调计数，默认 0）和 `chapters.reservationFencingToken`（记录章节预留所属 token）。
- 新增 `0005_workflow_fencing_tokens.sql`，通过 INFORMATION_SCHEMA 检查列是否存在后再添加；对已有数据库可避免重复 ADD COLUMN。journal 登记 idx=5；0004 的幂等兼容修复及 journal 登记已在前一提交完成。
- 仅完成数据结构，不代表 token 已在运行时生效。下一步必须把原子递增 claim、worker 心跳、终态更新、Canon 预留/释放/恢复和各业务事务校验全部接入 token。
- 验证：静态核对 schema 与迁移列定义一致；未执行 MySQL、TypeScript、Vitest 或 build。


### SAFE-004 — 运行时 fencing 接入（2026-12-16）
- 状态：IN_PROGRESS（需要继续逐路由核对并运行测试）
- 已实现：worker claim 时使用数据库原子表达式递增 `workflow_runs.fencingToken`；激活函数返回 workerId 与 fencingToken；心跳更新/复核、finishRun/failRun 均匹配 token；heartbeat timer 绑定 token；章节 reservation 写入 token，心跳续租、失败释放和过期恢复按 token 比对（兼容释放历史 null token reservation）。
- 已同步章节、小说、研究、视觉路由中 start/activate 返回值、worker run 查询条件、心跳停止与失败调用；相关 helper 单测参数已更新。
- 重要：本次为第一轮自动化接入，必须继续审查所有 worker-owned 事务写入条件，尤其确认 run terminal update 的 affected-row 结果与业务写入原子性；不得据此标记 SAFE-004 完成。
- 验证：远程源码静态变更；未执行 TypeScript、Vitest、MySQL 并发测试或 build。


### SAFE-004 — 运行时 token 校验加固（2026-12-16）
- 修正 `startOwnedRun`：正确解构并返回 `activateRunHeartbeat` 的 `{ workerId, fencingToken }`，避免将对象误当 workerId 传入路由。
- 加固所有章节/小说/研究/视觉 worker-owned workflowRuns 查询和状态更新：同时匹配 fencingToken 与 `leaseExpiresAt > now`；原有章节提取路径已包含租约检查，其他路径补齐租约条件。
- 状态仍为 IN_PROGRESS；还需检查业务事务内终态更新是否检查影响行数、取消与重试是否形成新 token，以及迁移与并发集成测试。
- 验证：静态源码检查；未运行 TypeScript、Vitest、MySQL 或 build。


### SAFE-004 — 迁移语句分段修正（2026-12-16）
- 修正 MySQL Drizzle migration 的执行分段：0004/0005 中每条 SET、PREPARE、EXECUTE、DEALLOCATE 均以 `--> statement-breakpoint` 分隔，避免迁移执行器将多条语句作为单条 query 发送。
- 修正 0004 的 ENUM 动态 DDL 字符串转义，避免 `planned/draft` 字面量提前结束外层 SQL 字符串。
- 验证：静态检查迁移语句分段与字符串转义；未连接 MySQL 实际执行。


### SAFE-004 — 原子递增 claim 修正（2026-12-16）
- 发现并修正第一轮接入中的关键遗漏：激活 worker 的 UPDATE 必须显式执行 `fencingToken = fencingToken + 1`，否则新建 run 默认 token=0 会被激活校验拒绝。现在 claim 更新通过 SQL 原子表达式递增，且仍以 `workerId IS NULL AND status='running'` 作为 compare-and-set 条件。
- 恢复器终态更新补充 fencingToken 条件；新增纯函数单测覆盖 token 代际不匹配。
- 验证：静态核对原子表达式和测试断言；未执行 Vitest/TypeScript/MySQL。


### SAFE-004 — 本轮提交记录（2026-12-16）
| Commit | 内容 | 状态 |
|---|---|---|
| `3ef393eb747fb37e1384248f689f2ad221841458` | 0004 幂等化并登记 Drizzle journal | 已推送；MySQL 验证待执行 |
| `eb30fe5ab0cc64aafd8613ba2f5fa99021b61e9f` | 增加 workflow/chapter fencing token schema 与 0005 migration | 已推送；MySQL 验证待执行 |
| `f4fdee067b4d40f1249fef01abee7c847da9605e` | worker token 第一轮路由接入 | 已推送；后续提交补正 claim/lease 细节 |
| `3125e08133b64d5ea0915b90720a02eabfb35181` | 修正 startOwnedRun 返回值并补充 live lease 条件 | 已推送 |
| `c1f332a26a0836b0b1e0dbd295dced5e07a8220f` | migration statement-breakpoint 与 ENUM 转义修正 | 已推送；MySQL 验证待执行 |
| `5acaf1698b9c9db80b4de06197bc4df29aeffce4` | 增加 token owner 纯函数及单测 | 已推送 |
| `2fb80a07758e97fcd90a218ef9882b7142471b13` | worker claim 原子递增 fencingToken | 已推送 |
| `3d5085424658ddf29f52ee9597ac6e9861921418` | 清理激活校验并补齐本轮提交台账 | 已推送 |

- 当前 SAFE-004 仍为 IN_PROGRESS：取消状态、全部任务写入入口最终审计、DB race tests、真实 MySQL migration/并发验证尚未完成。


### SAFE-004 — 静态覆盖核对（2026-12-16）
- 已核对 chapter/novel/research/visual 四类路由：workerId 条件数与 fencingToken 条件数分别为 8/8、8/8、12/12、2/2；所有这些 run-owned 查询/更新均同时具备 `leaseExpiresAt > now` 条件。
- 所有路由 `startOwnedRun` 调用均解构 fencingToken；research 的直接 `activateRunHeartbeat` 调用也已解构 token；未发现旧式 `stopRunHeartbeat(runId, workerId)` 或缺少 fencingToken 的 failRun 调用。
- helper 静态核对：claim 使用 `fencingToken = fencingToken + 1` 原子表达式；heartbeat/finish/fail 条件包含 workerId、fencingToken 和有效租约；章节预留心跳、失败释放和恢复器按 reservation token 保护。
- 代码库当前没有 `.github/workflows` CI workflow；本轮未运行真实测试，因此 SAFE-004 仍为 IN_PROGRESS/VERIFY_REQUIRED，不得视为已验收。


### SAFE-004 — 取消语义接入（2026-12-16）
- 新增 `system.cancelTask`：只允许资源所属用户取消 queued/running 任务；事务内锁定 run，Canon 提取按 run -> chapter 顺序释放匹配 worker/token 的章节预留，再将 run 置为 canceled、清空 worker/lease 并原子递增 fencingToken，使旧 worker 后续提交失败。
- 任务中心新增取消按钮与 queued/canceled 状态筛选；成功后刷新任务和仪表盘数据。
- 并发语义：若 worker 正式提交事务先获得 run 锁，取消请求等待并在终态后返回冲突；若取消先提交，worker 后续事务因状态/token 不匹配而失败。
- 验证：静态检查 API/界面调用链；未运行 TypeScript、Vitest、MySQL 并发测试或 build。


### SAFE-004 — 取消功能提交记录（2026-12-16）
- Commit：`916aae122c85170e889c9052f89e64213391924a`（API 事务取消、Canon reservation 释放、fencing token 递增、任务中心取消按钮与状态筛选）。
- 补充：任务中心在 queued/running 状态均启用轮询。取消是提交权撤销，不保证中断已发出的模型 HTTP 请求；模型返回后旧 worker 会因 status/token 校验失败而不能写入正式产物。
- 当前提交：`5fc3ff410d439238bf11d516c2b665e2c1906a4d`（任务中心排队状态轮询补齐），已推送。


### SAFE-004 — 恢复器 fencing 失效化（2026-12-16）
- 过期恢复器在将 run 标记 failed、清空 worker/lease 时同步原子递增 fencingToken；即使未来增加同 run 重试/重新激活路径，旧 generation 也不能复用原 token。
- Commit：`31a45cdc88528ee7f8a4c17e3e3372e7e0321980`（已推送）。
- 验证：静态检查恢复器终态更新包含 token 递增；未执行数据库并发测试。


### SAFE-004 — 本轮最终静态核对（2026-12-16）
- 远程分支 HEAD：`31a45cdc88528ee7f8a4c17e3e3372e7e0321980`。
- 四类 worker 路由 workerId/token/lease 条件数量一致：chapter 8/8/8，novel 8/8/8，research 12/12/12，visual 2/2/2。
- helper 确认 claim 与过期恢复均有 token 原子递增；heartbeat、finish/fail 和 reservation 心跳有 token 条件。
- 取消 API 在事务中锁定 run，Canon extraction 释放对应 token 的章节预留，并递增 fencingToken；任务中心已提供取消入口、queued/canceled 筛选及 queued/running 轮询。
- 当前仍未运行 MySQL 迁移、TypeScript、Vitest 或 build；仓库尚无 GitHub Actions workflow。因此 SAFE-004 继续保持 IN_PROGRESS，需完成真实验证和并发测试后才能关闭。


### CI-001 — GitHub Actions 持续集成基线（2026-12-16）
- 新增 `.github/workflows/ci.yml`，仅对 `fix/canon-approval-concurrency` 分支的 push、PR 和手动触发执行。
- Node.js 22 + npm ci（仓库已有 package-lock.json），执行 ESLint、TypeScript project check、Vitest、Vite/Node bundle build。
- 增加 MySQL 8.4 service，执行 `npm run db:migrate`，在干净数据库中验证迁移链（0000–0005）。
- CI 使用独立临时数据库凭据，不读取生产 secrets；不运行真实模型调用。
- 状态：VERIFY_REQUIRED。文件已提交后仍需 GitHub Actions 首次运行确认；当前执行环境不能观察远程 Actions 结果。
- TEST-001 的 workflow/Canon/审批/恢复数据库并发测试尚未实现；migration smoke test 不等同于业务并发集成测试。


### DB-001 — owner-scoped 查询索引第一阶段（2026-12-16）
- 静态审计范围：`db/schema.ts`、初始迁移及章节/小说/研究/任务路由中的查询条件。
- 发现：核心关联表多为单列关联索引；多个详情查询同时按 userId + project/entity id 过滤，并按 createdAt/updatedAt/id 排序；单列索引无法完整覆盖该访问路径。
- 新增迁移 `0006_owner_scoped_query_indexes.sql`，幂等补充 13 个复合索引：研究来源/结论/简报、章节、章节版本、草稿候选、Canon 变更/事实、伏笔、事件、视觉资产、workflow runs。
- 同步 Drizzle schema 的索引声明。迁移仅添加非唯一索引，不修改或删除历史数据。
- 暂不添加唯一约束：章节 `(novelId, number)`、章节版本 `(chapterId, version)` 等业务唯一性需先对目标数据库执行重复数据预检；当前没有生产数据库只读连接，不能推断历史数据无重复。
- 暂不添加外键：现有模型在多张子表同时保存 userId 与 parentId，简单 parentId 外键无法保证同一用户/同一项目归属；需先设计复合归属键和删除策略，不能用仅存在性约束冒充租户隔离。
- 状态：IN_PROGRESS / VERIFY_REQUIRED。已完成源码访问路径静态审计和 schema/migration 同步；未执行 MySQL migration、EXPLAIN、索引体积评估或重复数据预检。


### TEST-001 — MySQL worker fencing 并发测试第一阶段（2026-12-16）
- 新增 `api/workflow-fencing.integration.test.ts`，使用两个独立 MySQL 连接模拟同一 run 的并发 claim，断言只有一个 worker 能通过 workerId IS NULL 的 CAS 更新。
- 覆盖租约过期后新 worker 接管、旧 worker heartbeat/terminal update 被 fencingToken + lease 条件拒绝，以及旧 reservation generation 不能释放新 reservation。
- 测试仅在 `RUN_DB_INTEGRATION_TESTS=1` 时启用，避免普通无数据库的本地 Vitest 误连外部数据库；CI 的 MySQL service 会显式启用。
- 限制：本阶段测试直接验证数据库 CAS 条件，不等同于完整调用路由/恢复器事务；Canon 最终提交、审批并发、recoverExpiredRuns 真实集成测试仍待补。
- 验证状态：等待新 CI run。测试尚未在当前执行环境单独运行。


### TEST-001 — MySQL 集成测试类型兼容性修正（2026-12-16）
- 测试连接池类型从 callback API 的 `mysql2` 类型入口调整为 Promise API 的 `mysql2/promise` 类型入口，与 `createPool` 返回类型保持一致。
- 本次修正尚未经过 Actions TypeScript 编译；以新的 CI 结果为准。


### CI-001 — 首次 MySQL 迁移失败定位（2026-12-16）
- Run：`49687675244`，提交 `74f40014fd6829c09ab01440e7a070c4b9bcaca4`。
- 结果：MySQL 8.4 service healthy、`npm ci` 成功；`npm run db:migrate` 失败，后续 lint/typecheck/test/build 均因前置失败跳过。
- 静态定位：`0006_owner_scoped_query_indexes.sql` 文件末尾存在多余的 `--> statement-breakpoint`。迁移分段器会在该标记后产生空 SQL 片段，可能导致 MySQL 执行空语句失败；已删除末尾分隔符，保留语句之间的分隔符。
- 验证状态：这是基于迁移分段规则的根因修正，必须由下一次 MySQL CI 运行确认；当前尚不能标记迁移通过。


### SAFE-004 / TEST-001 — worker 事务终态原子性修复（2026-12-16）
- CI 基线确认：Run `49703016879` 对应提交 `f1612892c7fde4ae7528c475a73e40dcac3d00fc`，MySQL 迁移、ESLint、TypeScript、Vitest、生产构建全部成功。
- 风险修复：worker 业务事务开始时先以 `SELECT ... FOR UPDATE` 校验 run 的 running 状态、workerId、fencingToken 和有效 lease；锁取得后，取消/恢复器不能在该事务提交前改写 run。事务内终态 UPDATE 不再重复要求 lease 在事务结束时仍未过期，避免长事务跨越 lease deadline 后业务产物写入成功、run 终态更新却影响 0 行。
- 涉及路由：chapter、novel、research、visual 的 worker-owned 事务终态迁移。初始 SELECT FOR UPDATE 仍保留有效 lease 检查；终态 UPDATE 仍匹配 runId/status/workerId/fencingToken。
- 测试：新增 MySQL 集成测试，锁定有效 run 后模拟 lease 到期，验证同一事务仍可原子提交 waiting_approval 终态；验证测试只覆盖 SQL 锁/条件语义，仍需 CI 执行。
- 重要边界：不修改非 worker 审批流的 waiting_approval -> succeeded 更新；不放宽 heartbeat、failRun、recoverExpiredRuns 的过期 lease 防护。
- 状态：代码已提交后等待 CI。SAFE-004 / TEST-001 仍为 IN_PROGRESS，尚未完成真实路由级并发测试和完整取消/恢复 race 验收。
- 提交后静态复核发现 novel 路由中三处单行 `.where(and(...))` 的闭合括号与租约谓词位于同一行，批量移除谓词时一并删除了行尾闭合符；已在本补丁中补回并逐段核对。该补丁尚待 CI 编译验证。



### TEST-001 — Canon 过期恢复事务覆盖（2026-12-16）
- 新增 MySQL 集成场景：构造已过期的 Canon extraction run 和带 worker/token/version 的章节预留。
- 单个事务按生产恢复器的 run → chapter 锁顺序执行；恢复章节原状态并清空 reservation 字段，再将 run 标记 failed、清空 worker/lease 并递增 fencingToken。
- 断言提交后章节状态恢复为预留前状态、预留元数据全部清空，run 进入 failed 且 token 从 14 递增到 15。
- 测试验证恢复事务的 SQL 锁/条件/原子提交协议，不等同于直接调用 `recoverExpiredRuns()` 的函数级集成测试；后续仍需补真实 helper 调用与 cancel-vs-worker 并发竞态。
- 验证状态：等待本次 GitHub Actions 的 MySQL migration、TypeScript、Vitest 与 build 结果；未在本地执行。


### TEST-001 — cancel-vs-worker 事务锁竞态（2026-12-16）
- 新增两条 MySQL 双连接集成场景，验证取消与 worker 正式提交事务争抢同一 workflow run 行锁时的两种合法顺序：
  - 取消先持有 run 锁：将状态置为 canceled 并递增 fencingToken；等待中的 worker 所有权查询在取消提交后返回空集，旧 worker 不得写入。
  - worker 先持有 run 锁：worker 原子提交 waiting_approval 终态；等待中的取消查询随后只能看到终态，不能再撤销已经提交的结果。
- 测试使用两个独立 MySQL connection 和真实事务锁，不调用模型服务；仍属于 SQL/事务协议集成测试，不等同于调用 system.cancelTask 路由或完整业务 worker 函数。
- 验证状态：等待本次 GitHub Actions MySQL、Vitest、TypeScript、build 执行；当前未在本地运行。


### SAFE-004 — 取消事务 helper 单元测试（2026-12-16）
- 新增 `cancelWorkflowRun` 单元测试，覆盖 Canon reservation 正常释放并核验 token 递增、reservation 释放失败时阻止 run 取消、用户/任务不存在、run 状态迁移后置条件不成立、终态任务拒绝取消。
- 测试通过事务 mock 验证函数级分支与回滚路径；真实锁竞争仍由 MySQL integration suite 覆盖，不能替代 MySQL 数据库集成测试。
- 等待 CI 执行。


### CI-001 — Run #11 lint 失败修复（2026-12-16）
- Run：`49711749639`，提交 `3c5b78a36dd67c358cc5e0bd7205ec00e6b5abc8`。
- 失败原因：ESLint 报告 `api/cancel-workflow.test.ts` 的 `builder` 可改为 const，以及 `api/system-router.ts` 中 `or`、`isNull`、`sql`、`chapters` 四个未使用导入；数据库迁移步骤已成功，lint 失败导致 TypeScript、Vitest、build 被跳过。
- 修复：将 mock query builder 改为 const 初始化；删除 system router 中已随取消事务抽取而不再使用的导入。
- 验证：修复已推送后仍须以新 CI 结果为准；Run #11 不计为测试通过。


### SAFE-004 / TEST-001 — 过期恢复器事务后置条件与真实函数级集成测试（2026-12-16）
- 修复 `recoverExpiredRuns()`：Canon 章节预留先按 reservationRunId 锁定，再核对 workerId 与 fencingToken；发现预留属于不同 worker generation 时抛出 CONFLICT，使 run 与 chapter 的整个事务回滚，不再静默遗留预留后将 run 标记 failed。
- 章节预留释放后重新查询确认 reservationRunId 已清空；run 更新后重新查询确认 status=failed、workerId/leaseExpiresAt 为空且 fencingToken 精确递增 1。任何后置条件不成立都会回滚整个恢复事务。
- `api/workflow-fencing.integration.test.ts` 改为直接导入并调用生产 `recoverExpiredRuns()`，不再只复刻 SQL 协议；增加 fencing generation 不匹配时事务回滚的 MySQL 场景。
- 验证状态：等待 GitHub Actions 执行 MySQL、ESLint、TypeScript、Vitest 和 build；尚不能标记 SAFE-004 / TEST-001 完成。

### SAFE-004 / TEST-001 — 恢复器批次隔离与接管竞态（2026-12-16）
- 修正 `recoverExpiredRuns()` 的事务粒度：候选 run 先做轻量扫描，再逐个开启独立事务；每个事务内重新按 runId、running 状态和过期 lease 条件执行 `SELECT ... FOR UPDATE`，避免候选扫描后被续租/接管的任务遭误恢复。
- 单条 Canon reservation generation 冲突仅回滚该 run 的事务，记录冲突日志并继续处理其他候选；非冲突数据库异常仍向上抛出。返回值只统计实际恢复成功的 run 数。
- Canon 恢复现在无论 run.workerId 是否为空都会先按 reservationRunId 查找章节预留；若仍存在 reservation 但 worker/token 无法证明归属，则跳过并保留现场，避免孤儿 reservation 被静默遗留。
- 新增 MySQL 双连接集成测试：一条冲突的 Canon reservation 不阻止同批其他过期 run 恢复；恢复器等待 run 行锁期间若新 worker 更新 token 并续租，恢复器重新校验后必须跳过该 run。
- 验证状态：代码已推送到分支，等待 GitHub Actions 对 MySQL migration、ESLint、TypeScript、Vitest 和生产构建执行验证；本轮尚未取得 CI 结果。SAFE-004 / TEST-001 继续保持 IN_PROGRESS。

- CI #16（commit `ea5a83b`）结果：数据库迁移、ESLint、TypeScript 均通过；Vitest 59 项中 58 项通过，唯一失败是旧 generation mismatch 测试仍断言函数整体 reject，与逐条事务隔离后的“跳过冲突并继续”契约不一致。已将该测试改为调用恢复器后直接核验冲突 run 与 reservation 均保持原状，不再依赖批次返回数量（恢复器会同时处理测试套件中其他过期候选）。修正提交 `0f4bab2`，等待新 CI。

### SAFE-004 — Canon 最终提交再次验证章节 reservation
- 在模型提取结果落库前，最终事务除验证 workflow run 的 status/workerId/fencingToken/lease 外，现同时验证章节仍处于 review、版本未变化，且 reservationRunId、reservationWorkerId、reservationFencingToken、reservedChapterVersion 与本次执行代次完全一致。
- 章节清理 reservation 的 UPDATE 增加完整 generation/version 条件；随后在同一事务内回读并验证章节仍为 review、新版本已写入、reservationRunId 已清空，否则抛 CONFLICT 回滚整个 Canon 结果写入。
- 代码提交 `aa58070`。CI #16 的旧断言修正提交 `0f4bab2` 与台账提交 `61ec84c` 已推送；两条对应 CI 正在运行。当前 Canon 最终提交修复也已推送，等待新 CI 验证。SAFE-004 / TEST-001 保持 IN_PROGRESS。

- 额外数据完整性保护：`chapters.reservationRunId` 目前只有普通索引而非唯一约束。恢复器现对同一 run 关联多条章节 reservation 的异常状态 fail-closed，单条 run 事务回滚并记录冲突，不再只释放查询结果中的第一条 reservation。提交 `4af8769`。

- 新增 MySQL 集成测试覆盖同一 Canon run 被异常关联到两条章节 reservation 的情况：恢复器必须保留 run 与两条 reservation，不得只清理第一条。测试提交 `687d912`；本轮代码变更汇总等待 CI 验证。

### SAFE-004 / TEST-001 — Canon 审批任务归属隔离（2026-12-16）
- CI 基线确认：Run `49729274111` 对应提交 `b6d4255b6ee49fe5d38991d3b9d10386900d88cf`，MySQL migration、ESLint、TypeScript、Vitest、production build 全部成功。
- 发现审批完成条件存在跨任务误更新：`reviewCanon` 原先按 userId/novelId/type/title/status 批量完成同章节同标题的所有 `waiting_approval` Canon run；同一章节重复提取或保留历史待审任务时，审批一个批次可能提前结束另一个批次。
- `canon_changes` 新增可空 `workflowRunId` 及普通索引，新增幂等迁移 `0007_canon_change_workflow_ownership.sql` 并登记 Drizzle journal。历史记录保持 NULL，不根据标题或时间猜测归属。
- Canon 提取写入每条变更时保存当前 runId；`reviewCanon` 分开核对章节级待审数量与 run 级待审数量：章节状态仍按整章待审情况决定；工作流只在其自身 runId 下无 pending 变更时，按精确 runId 更新为 succeeded。旧记录 workflowRunId=NULL 不触发任何批量任务完成。
- 增加 MySQL 集成测试：两个独立提取 run 共享同一章节时，处理完 run A 的全部变更只能完成 run A，run B 必须继续保持 waiting_approval。
- 本轮代码已推送，等待新 CI 对 0007 migration、ESLint、TypeScript、Vitest 和 production build 验证。SAFE-004 / TEST-001 仍为 IN_PROGRESS；本测试验证数据库归属隔离，不等同于调用 tRPC reviewCanon 路由的完整端到端并发测试。

- CI 验证结果：Run `49729816765` 对应提交 `3f621b3fea54d5e84ac0507dbbb7da1c5d3c8b15`，MySQL migration（含 0007）、ESLint、TypeScript、Vitest、production build 全部成功。
- 后续静态复核又发现两个相邻边界：Canon 提取返回 0 条变更时仍进入 waiting_approval，且章节正文最终批准路径曾再次按标题批量结束所有同名 Canon run。已修正为 0 条变更直接 succeeded，并移除章节正文批准路径对 Canon workflow 的重复/批量完成；Canon workflow 只由其所属变更全部处理完毕时结束。该补丁提交 `1399051`，等待新 CI 验证。

### SAFE-004 / TEST-001 — 章节合同与候选正文的 workflow 归属（2026-12-16）
- 在 Canon 修复后继续静态审查，发现章节合同保存与候选正文处理仍按章节标题批量结束同名 waiting_approval runs；重复生成时存在跨任务误完成风险。
- `chapter_versions`、`draft_candidates` 新增可空 `workflowRunId` 和对应索引；新增幂等迁移 `0008_plan_draft_workflow_ownership.sql` 并登记 Drizzle journal。历史数据保持 NULL，不推测旧记录归属。
- 章节合同生成时把 runId 写入对应版本快照；作者保存时只根据当前章节版本快照的 workflowRunId 完成该条 chapter_plan run。
- 候选正文生成时把 runId 写入 draftCandidates；接受/拒绝候选后仅统计该 runId 的待处理候选，并只完成对应 chapter_draft run。移除按章节标题批量完成所有同名任务的逻辑。
- 新增 MySQL 集成测试覆盖两个 run 的章节合同版本/候选正文关联及候选处理隔离；CI Run `49730453939`（HEAD `a76f3008afe0f74d7771e00ac9735e4e5becbf77`）的 MySQL migration（含 0008）、ESLint、TypeScript、Vitest、production build 全部成功。
- 本轮代码提交：`2b2e817`（schema）、`89588fe`（0008 migration）、`242e18b`（journal）、`d4b698d`（路由归属接入）、`0a74fa5`（集成测试）。SAFE-004 / TEST-001 仍为 IN_PROGRESS。
- 前序 Canon 精确归属和空结果修复 CI：Run `49730068884`，提交 `056e1b2d5a3df733bea0091e1ac699358114689f`，MySQL migration、ESLint、TypeScript、Vitest、production build 全部成功；本节新增 0008 尚未纳入该次 CI。

- CI 验证：Run `49730453939` 对应提交 `a76f3008afe0f74d7771e00ac9735e4e5becbf77`，迁移 0000–0008、ESLint、TypeScript、Vitest、production build 全部通过。SAFE-004 / TEST-001 仍为 IN_PROGRESS，尚未完成 tRPC 路由级审批并发与全链路业务验收。

### SAFE-004 / TEST-001 — 小说档案与研究审批任务归属（2026-12-16）
- 复核确认 `approveBlueprint` 仍按 `novelId + workflow type` 批量结束 waiting_approval 任务；`reviewFinding` 仍按 source/title 匹配任务；`createFromBrief` 也会批量结束同一 researchId 下的 idea_research 任务。
- `characters`、`world_rules`、`plot_events`、`research_findings`、`learning_briefs` 新增可空 `workflowRunId` 与索引；新增幂等迁移 `0009_novel_research_workflow_ownership.sql` 并登记 journal。历史记录保留 NULL，不猜测来源。
- 完整建档、人物/规则候选、章节合同、研究样本分析、创意研究、学习简报写入时绑定实际 runId；`reviewFinding` 改为锁定 finding 后按其 workflowRunId 统计待审项并完成精确 run；`createFromBrief` 只结束 brief 自身来源的 idea_research run。
- `approveBlueprint` 收集人物、规则、章节版本及待确认研究结论所关联的来源 runId，仅更新这些精确任务，不再按 novelId/type 批量完成；同时移除先前按整个 researchId 无条件确认研究结论的重复更新。
- 新增 MySQL 集成测试覆盖两个 workflow 的人物、规则、事件、研究结论、学习简报归属，以及处理 run A 的研究结论不会清空 run B 的待审项。
- 本轮代码已推送，等待 CI 对迁移 0009、ESLint、TypeScript、Vitest 和 production build 验证。SAFE-004 / TEST-001 仍为 IN_PROGRESS；新增测试验证数据库隔离契约，尚不替代完整 tRPC 路由并发/事务验收。
- 复核补充：审批整套蓝图时同时纳入关联 learningBrief 的来源 workflowRunId，避免只有简报而无候选 finding 的边界场景遗漏；提交 `4d16378`。最终 CI 以本轮台账提交后的 HEAD 为准。

- 并发复核补充：研究结论逐条审批若只锁各自 finding 行，并发处理同一 run 的不同 finding 可能出现双方都观察到对方仍 pending，导致任务一直无法完成。现改为先锁定来源 workflowRun，再锁 finding 并统计该 run 的 pending 项；整套蓝图审批也按 runId 排序先锁所有相关 workflow，再更新研究结论，统一 run → finding 锁顺序，降低死锁与漏完成风险。代码提交：`1ca386a`、`ffb5f17`。
- 类型覆盖复核：发现人物/世界规则生成任务实际类型为 `story_bible`，已纳入来源产物审批后的精确任务完成类型集合，避免产物已批准但该任务仍停留 waiting_approval；提交 `1aa9500`。
- 最终 CI 验证：Run `49741285175` 对应 HEAD `089dd9ad0aee8d8c31ccfc8f74686df03cc51c06`，migration（含 0009）、ESLint、TypeScript、Vitest、production build 全部通过。审批串行化和 `story_bible` 类型覆盖均已包含在该 HEAD 中。SAFE-004 / TEST-001 继续保持 IN_PROGRESS，尚需路由级并发测试与完整业务验收。

- 审批范围复核（本轮）：发现 `approveBlueprint` 曾按整个 `researchId` 确认所有待审研究结论，并收集同项目所有 finding 的 workflowRunId。这会把同项目其他独立分析任务的候选结论一并批准。现收窄为仅确认与当前小说所绑定 learning brief 的精确 `workflowRunId`；历史 brief 的 `workflowRunId = NULL` 时不推断来源、不批量确认。
- `reviewFinding` 对非空但不存在的来源 workflowRunId 改为 fail-closed；事务内再次校验 finding 的 workflowRunId 与事务外引用一致；并支持 `idea_research` 与 `research_analysis` 在该来源 run 的所有 finding 复核完成后精确结束。
- 新增 MySQL 双连接测试覆盖同一 run 不同 finding 的并发审批串行化，以及同一 research project 下无关 run 的审批隔离。该测试验证数据库锁与过滤契约，不等同于 tRPC HTTP/router 端到端测试。
- 当前状态：SAFE-004 / TEST-001 仍为 IN_PROGRESS，待本轮 CI 与真实 tRPC 路由级并发验证。

### CI-001 / TEST-001 — Run #67 lint 阻断修复（2026-12-16）
- 失败基线：Run `49747029101`，提交 `6d539d41a791742a7cd509fbdd04e830f7852682`。MySQL 8.4 service 初始化、`npm ci` 与迁移 0000–0009 成功；ESLint 在 `api/workflow-fencing.integration.test.ts:617` 报告 `insert` 已赋值但未使用，导致 TypeScript、Vitest、production build 未执行。
- 修复：并发研究结论审批测试仅需执行 INSERT，不消费 `ResultSetHeader`；移除无用的解构绑定，保留泛型与 SQL 写入行为。
- 状态：代码修复已提交推送；本次提交触发的 CI 尚待执行/确认。不得将 Run #67 视为通过，也不得据此关闭 SAFE-004、TEST-001 或 CI-001。
- 后续：以新 HEAD 的 CI 为准，依次确认 migration、ESLint、TypeScript、Vitest、production build；若出现后续失败，按实际日志继续修复并更新本台账。

### CI-001 / TEST-001 — Run #68 TypeScript 回归修复（2026-12-16）
- Run：`49755749122`，提交 `f717012f4e29e99e7a8b727157fc6b9826d8cdb5`。MySQL migration 与 ESLint 均通过；TypeScript 在 `api/workflow-fencing.integration.test.ts:153,165` 报告 `insert` 未定义，Vitest 与 production build 因前置失败跳过。
- 根因：移除并发审批用例中未使用的 INSERT 结果绑定时，误影响了 Canon 恢复测试中仍需通过 `insert.insertId` 记录/查询章节 ID 的绑定。
- 修复：仅在 Canon 恢复测试中恢复 `const [insert]`；并发审批测试继续不绑定 INSERT 返回值，避免原 lint 错误复发。
- 状态：修复已推送。Run #68 不计为通过；其后 Run #69 已在最终修复提交上完整通过。SAFE-004 / TEST-001 仍未验收。


### CI-001 — Run #69 全量验证通过（2026-12-16）
- Run：`49763831420`，HEAD `5cb967bbe35f4413189c49a7635d0ed779d4259a`（`Restore Canon recovery test insert result binding`）。
- 结果：GitHub Actions job `Lint, typecheck, test, build, and migrate` 全部成功；MySQL 8.4 容器初始化、依赖安装、迁移 0000–0009、ESLint、TypeScript project check、Unit tests、Production build 均为 completed/success。
- 本次确认：Run #67 的 ESLint 未使用变量修复没有破坏 Canon 恢复测试；Run #68 暴露的 `insert` 绑定缺失已修复。
- 验收边界：CI 工作流本身已能稳定执行当前门禁，但 TEST-001 仍缺真实 tRPC/router 级并发与取消/审批端到端场景；因此 CI-001 仍保持 VERIFY_REQUIRED，不能把数据库层测试等同于完整业务验收。
- 后续：优先补齐 `finishRun` / `failRun` 对失效 worker 的显式失败语义和对应测试，再推进 router-level concurrency suite。


### SAFE-004 — 终态迁移的行锁、租约校验与 fencing 代次失效（2026-12-17）
- 发现问题：此前 `finishRun` / `failRun` 使用带 workerId、fencingToken 和 lease 条件的单条 UPDATE，但未检查是否实际更新成功；失效 worker 可能在更新 0 行后仍被调用方当作正常结束，且终态迁移未推进 fencing token。
- 修复：新增统一 `transitionOwnedRun`；在事务内先以 `SELECT ... FOR UPDATE` 锁定 run，并同时验证 `running + workerId + fencingToken + leaseExpiresAt > now`。任何凭据缺失、代次不匹配或租约过期均抛出 TRPC CONFLICT，不执行终态写入。
- 终态写入在同一事务内清空 worker/lease、写入 succeeded/waiting_approval/failed，并将 fencingToken 单调递增 1；随后回读验证终态、下一代 token、worker/lease 清空，验证失败则回滚。heartbeat 仅在事务成功提交后停止，避免无效调用提前终止仍有效 worker 的本地心跳。
- 单元测试新增：失效 worker、过期租约、终态回读失败、缺失/非法凭据拒绝；保留成功结束、失败信息脱敏和日志验证。
- MySQL 集成测试新增：真实调用 `finishRun` / `failRun`，验证终态持久化、token 递增、worker/lease 清空，以及重复旧代次调用返回 CONFLICT。
- 验证状态：本次修改尚未运行本地测试；必须以该提交触发的 GitHub Actions MySQL migration、ESLint、TypeScript、Vitest、production build 结果为准。SAFE-004 / TEST-001 保持 IN_PROGRESS；CI-001 保持 VERIFY_REQUIRED。


### CI-001 — Run #71 lint 修复（2026-12-17）
- Run：`50016386551`，提交 `72bf597d8b783c0f40d84fcf4887c3ec19f82ca8`。
- 结果：MySQL 8.4 初始化、依赖安装和迁移 0000–0009 成功；ESLint 在 `api/studio-helpers.test.ts:2` 报告未使用的 `TRPCError` import。TypeScript、Vitest、production build 因 lint 失败跳过。
- 根因：测试重写后使用 `rejects.toMatchObject({ code: "CONFLICT" })`，不再直接引用 TRPCError 类，但保留了无用 import。
- 修复：移除该测试文件未使用的 import；不改变测试逻辑与生产代码。
- 状态：lint 修复已准备提交；Run #71 不计为通过。SAFE-004 / TEST-001 保持 IN_PROGRESS，CI-001 保持 VERIFY_REQUIRED。


### CI-001 / SAFE-004 — Run #72 测试 mock 契约修复（2026-12-17）
- Run：`50016699237`，HEAD `5e29f1c8cda0861e6ec24e97fd64b7479199303e`。
- 结果：MySQL 8.4 初始化、迁移 0000–0009、ESLint、TypeScript project check 均通过；Vitest 在 `api/studio-helpers.test.ts` 中 6 项失败，production build 因测试失败跳过。
- 根因：生产代码对 Drizzle SELECT 结果使用数组解构（`const [run] = await ...`），但该测试文件的 mock 将 `selectWhere` 直接解析为对象或 null；这与真实 Drizzle 查询返回的行数组不一致，导致 `TypeError: (intermediate value) is not iterable`，并掩盖预期的 CONFLICT 断言。
- 修复：将测试 mock 的成功查询结果改为 `[ownedRun]` / `[{ id: 19 }]`，无结果改为 `[]`，保持生产代码的真实查询契约与失效 worker/过期 lease/回读失败断言不变。
- 状态：测试 mock 修复已准备提交并推送；需以新 CI 确认 Vitest 与 production build。SAFE-004 / TEST-001 仍为 IN_PROGRESS，CI-001 仍为 VERIFY_REQUIRED。


### DB-001 — 业务唯一性约束与历史重复数据 fail-closed 预检（2026-12-17）
- CI #73（Run `50026401185`，HEAD `e50bc0133046d51d09368d305be83a321550ae45`）已完整通过：MySQL 8.4 初始化、迁移 0000–0009、ESLint、TypeScript、Vitest、Production build 均成功。
- 写路径核查：`createChapter` 在事务内锁定所属 novel 行后分配章节号；章节版本写入路径（保存、接受候选、合同生成、Canon 正式提交）均锁定章节行并递增版本；Canon 审批先锁定 canon_changes 且只允许 pending 变更通过一次审批后插入 canon_facts。因此三组唯一键与当前业务语义一致。
- 新增迁移 `0010_business_uniqueness_constraints.sql`：`chapters(userId, novelId, number)`、`chapter_versions(chapterId, version)`、`canon_facts(changeId)` 唯一索引。迁移先对三组键做重复数据预检；若历史重复存在，使用临时 guard 主键冲突使迁移在任何 ALTER 前失败，不删除、不合并、不覆盖任何历史记录。唯一索引创建具备 INFORMATION_SCHEMA 检查，重复执行不会重复添加索引。
- 同步 Drizzle schema 的 uniqueIndex 定义与 migration journal 0010。
- 风险边界：当前 CI 使用空白 MySQL 数据库，只能验证迁移语法与新库建表；不能证明生产历史库不存在重复数据。生产部署前必须分别执行重复项 SELECT 预检并人工制定保留/修复方案；本迁移会 fail-closed。
- 状态：DB-001 继续 IN_PROGRESS，待 Run #74 验证 MySQL 迁移及完整门禁；不能将 CI 空库通过等同于生产数据预检完成。


### AUDIT-001 — 产品能力全景盘点与未来优化任务图（2026-12-17）
- 新增 `docs/product/PRODUCT_CAPABILITY_AUDIT_AND_ROADMAP.md`，基于 `fix/canon-approval-concurrency` / `c4b56976b3b3824b7b2408102c3b32df69c00af4` 的页面路由、Studio 页面、tRPC Router、Drizzle Schema、迁移、测试和 README 完成代码级盘点。
- 覆盖创意立项、研究、小说蓝图、人物、世界规则、剧情/伏笔、章节生产、Canon、上下文记忆、视觉资产、任务执行、导出、设置、API、数据模型和工程测试。
- 增加已实现/部分实现/缺失/待实机验收边界，避免把源码存在误写成生产端到端完成。
- 增加未来优化 Mermaid 依赖图和 P0–P3 任务矩阵，覆盖数据完整性、worker/任务可靠性、Canon 生命周期、长期记忆、章节质量闭环、多 Agent DAG、UI/UX 和产品化。
- 专门增加大众审美与可用性研究：以现有暖纸色/墨色/朱砂品牌方向为基础，提出 Editorial Calm 视觉路线；参考 Novelcrafter、Plottr、Apple HIG、WCAG 2.2 和 2026 SaaS UI 趋势，明确设计系统、页面改造点和可测量验收指标。
- 审计边界：未进行生产数据库、真实模型、浏览器截图回归或用户可用性测试；文档明确记录这些限制。
- 状态：文档已提交并推送至 `fix/canon-approval-concurrency`，提交 `a88926c36345e8f54488c0a5c337ac8131f87599`；本次不修改业务代码，不改变既有任务状态。


### DB-001 — 数据完整性审计（第一轮源码审计）
- 状态：IN_PROGRESS
- 审计基线：`13493d21b0d955284f97cfb40550b0d3df0d29fe`（`fix/canon-approval-concurrency`）。
- 已核实文件：`db/schema.ts`、`db/migrations/0000~0010`、`api/novel-router.ts`、`api/chapter-router.ts`、`api/research-router.ts`、`api/visual-router.ts`、`api/studio-helpers.ts`、`api/system-router.ts`。
- 第一轮结论：
  1. 当前 18 张业务表的初始建表迁移未定义数据库外键；关联完整性主要依赖应用层查询和写入事务。仅添加单列外键不能保证 `userId` 与父记录属于同一用户。
  2. 章节唯一键当前为 `(userId, novelId, number)`。若同一 `novelId` 被写入不同 `userId` 的异常行，该约束仍允许同一小说同一章节号重复；应先审计并修复/隔离跨所有者异常，再评估改为 `(novelId, number)`。
  3. `chapter_owner_novel_number_idx` 与 `chapter_owner_novel_number_unique` 列序完全相同，存在冗余索引候选；需确认查询计划后再删非唯一索引。
  4. 多组关联字段目前只有普通索引，没有参照完整性约束：研究来源/结论/简报、小说与研究/简报、小说子资源、章节版本/候选、Canon 变更/事实、伏笔章节、事件、视觉资产、workflow run 产物关联。
  5. 多个子表同时保存 `userId` 与父级 ID；必须检查父子所有者一致性，不能仅检查父记录存在。
  6. 当前未取得生产/测试数据库的只读连接，不能断言历史孤儿记录、跨用户错配或重复数据实际存在/不存在。所有数据层结论需通过诊断 SQL 在目标数据库执行后才能关闭。
  7. 视觉上传路径先写对象存储，再分别插入 `stored_files`、更新 `visual_assets`；若中间失败可能产生孤儿对象/文件元数据。该项登记为文件资源一致性子项，后续与事务/补偿清理一并处理。
- 已形成详细审计矩阵与只读诊断 SQL：见 `docs/engineering/DB_INTEGRITY_AUDIT.md`。
- 本轮未修改业务 schema 或迁移，避免在未知历史数据状态下施加破坏性约束。
- 下一步：在可访问的 MySQL 测试/目标数据库执行诊断 SQL；据结果制定 fail-closed 清理/约束迁移，再补齐父子归属并发集成测试。


### DB-002 — 章节唯一业务键收敛（代码与迁移）
- 状态：IMPLEMENTED，等待 CI 与真实数据库升级验证
- 依据：DB-001 源码审计确认章节业务唯一键应为 `(novelId, number)`，原约束 `(userId, novelId, number)` 不符合业务语义。
- 变更：新增迁移 `0011_chapter_novel_number_unique.sql`，先按 `novelId, number` 做 fail-closed 重复预检；无重复时先创建新唯一索引，再移除旧唯一索引和被新索引覆盖的两个普通索引。
- schema：章节索引声明收敛为 `chapter_novel_number_unique(novelId, number)`，去掉同前缀冗余索引声明。
- 数据安全：不改写、不合并、不删除任何历史章节；若发现重复，迁移在删旧索引前失败，保留原约束。
- 验证边界：当前尚未连接真实 MySQL 数据库执行迁移；等待 GitHub CI 的空库迁移/构建检查。真实数据重复诊断仍属于 DBI-001。
- 后续：检查 CI；补充针对跨 userId 同 novelId 重复章节的迁移失败验证，并继续 DBI-003 研究链归属约束设计。


### DB-003 — 视觉资产父子归属与上传元数据原子性
- 状态：IMPLEMENTED，等待 CI
- 发现：`visualRouter.save` 原先只验证资产自身 owner/novel，却未验证可选 `chapterId`、`characterId` 是否属于同一小说和用户；更新时也只按资产 ID 更新。上传图片后 `stored_files` 插入与 `visual_assets.fileKey` 更新是两个独立数据库操作。
- 修复：保存视觉资产时在事务中校验章节/人物均属于目标小说及当前用户，并对关联行加锁；更新资产时按 id + userId + novelId 定位并锁定。上传后在一个数据库事务内锁定资产、插入文件元数据并绑定 fileKey；审批更新增加 userId 条件。
- 边界：对象存储 PUT 仍在数据库事务外，若 PUT 成功而数据库事务失败，仍可能留下对象存储孤儿对象；该补偿清理属于 DBI-008，未宣称解决。
- 验证：等待当前分支 CI；尚未执行生产对象存储故障注入测试。


### DBI-008 — 视觉资产对象存储与数据库文件元数据补偿清理（2026-12-18）
- 状态：IN_PROGRESS；基础补偿实现及全局引用检查补丁已通过 CI #86，替换对象清理安全测试已新增，新提交 CI 尚未完成。
- 源码复核：`visualRouter.uploadImage` 先写对象存储，再在 MySQL 事务中插入 `stored_files` 并绑定 `visual_assets.fileKey`；事务失败时原实现没有补偿删除。并发替换同一资产时，旧对象和旧元数据也可能持续残留。
- 实现：
  1. 新增 `api/lib/storage-compensation.ts`：持久化失败后先查询数据库确认新 key 是否已被引用；仅在确认未引用时删除对象。若提交结果不明确且引用检查失败，则保留对象，避免误删已提交数据引用的文件。
  2. 新增 `api/lib/storage-compensation.test.ts`，覆盖持久化成功、事务回滚后清理、提交确认丢失但记录已存在、对象删除失败、引用检查失败五种结果。
  3. `uploadImage` 改为在锁定资产行的事务中读取旧 `fileKey`、插入新文件元数据并绑定新 key；提交成功后检查旧 key 是否仍被其他视觉资产引用，未被引用时删除旧对象并清理对应文件元数据。
  4. 补偿清理失败只记录资产 ID、对象 key 和错误，不覆盖原始数据库异常；清理失败时保留可供后续核查的状态，不伪称已清理。
- 代码提交：
  - `678a51d8b6af9bc1cc6476fc27fbc304f16bcbd2` — 增加上传补偿执行器。
  - `cf390a5f226f06f9e294ce973b97fa93972b7451` — 增加补偿边界单元测试。
  - `c1ee4822fac47b9b720a508a2e4c2aabb93d2290` — 接入视觉资产上传与替换流程。
- CI：Run #83（`50208346775`）在容器初始化阶段取消，未执行任何代码门禁，不能计为通过。随后对进度文档提交 `f3a13d9a5fc5483c240964e368e10a4e45065a08` 触发的 Run #84（`50208394410`）已完整通过：MySQL 8.4 初始化、依赖安装、迁移、ESLint、TypeScript、Vitest、Production build 均成功；该 HEAD 包含 DBI-008 的实现代码。Run #85（`50208432702`）因容器初始化阶段取消，不影响 Run #84 的成功结果。
- CI 后复核发现补偿引用检查原先只检查当前资产。已修正为按对象 key 全局检查所有视觉资产引用，避免共享 key 被误删；提交 `509592f576777ee8b8af69f12fc6eea4c1ca56cd`。该补丁需要新的 CI 验证。
- 验收边界：补偿执行器单元测试已纳入并由 Run #84 通过；尚未完成真实 MySQL + 对象存储故障注入，也未完成 orphan 扫描/重试队列。因此本任务保持 IN_PROGRESS，不标记 DONE。

### DBI-008 — 全局对象引用检查补丁（2026-12-18）
- 复核 Run #84：对应的进度提交包含 DBI-008 代码；MySQL migration、ESLint、TypeScript、Vitest、production build 全部通过。
- 额外发现并修复补偿边界：对象 key 是存储层全局标识，提交结果不明确时必须检查所有 visual_assets，而不能仅检查当前 asset。现改为按 fileKey 全局查询，只有确认全库无视觉资产引用才执行对象删除。
- 代码提交：`509592f576777ee8b8af69f12fc6eea4c1ca56cd`。
- 全局引用检查补丁对应 CI Run #86（`50209252148`）已完整通过：MySQL migration、ESLint、TypeScript、Vitest、Production build 全部成功。
- 后续加固：抽取 `cleanupUnreferencedReplacedObject`，统一替换对象清理；只有全局确认无资产引用才删除对象，且对象删除成功后才删除 `stored_files` 元数据。新增 4 个测试覆盖共享引用保留、删除顺序、对象删除失败保留元数据、引用检查失败时 fail-closed。
- 后续代码提交：`b6d74ca8d05a3c62191ba028f9514d6d86c19ddd`（清理 helper）；`57d267cd0b8fcf4f47f62b2018d868f233e84424`（接入视觉路由）；`3bd7ad8eae7ce34181d10d7ff4abf02120b7bc96`（补齐替换清理测试）。这些提交需由新 CI 验证。
- 真实对象存储故障注入和孤儿对象扫描/重试机制仍未实现，DBI-008 继续 IN_PROGRESS。


### DBI-008 — 替换对象清理安全性测试补强（2026-12-18）
- 已确认全局引用补丁对应 CI Run #86（`50209252148`）全部通过，包括迁移、lint、typecheck、Vitest 和 production build。
- 为替换旧图片路径抽取 `cleanupUnreferencedReplacedObject`，使“引用检查 → 删除对象 → 删除元数据”的顺序可独立测试。
- 新增测试覆盖：其他资产仍引用时不删除；无引用时先删对象再删元数据；对象删除失败时保留元数据并报告；引用检查失败时不执行删除。
- 代码提交：`b6d74ca8d05a3c62191ba028f9514d6d86c19ddd`、`57d267cd0b8fcf4f47f62b2018d868f233e84424`、`3bd7ad8eae7ce34181d10d7ff4abf02120b7bc96`。
- 验证：代码提交触发 Run #88（`50209741017`）、#89（`50209758974`）、#90（`50209774670`），三次均在 Initialize containers 阶段取消，Checkout 与所有代码门禁均 skipped；不是代码失败，也不是通过。已对 Run #90 job `154851159335` 发起重跑，当前 run 状态 queued，等待完整结果。
- 研究文件上传链补偿：已将 `researchRouter.importFile` 的 `stored_files` 与 `research_sources` 写入合并为同一 MySQL 事务，并接入上传失败补偿；事务锁定并复核 research owner，提交失败后全局检查 research_sources / visual_assets 是否仍引用对象 key，确认无引用才删除对象。提交：`8d7f9f121b5c3155bfce55f46b4f49e15ec730ea`、`1a67bbc046063086db771df1a31c6cf6c9cfa490`。
- 未完成：真实对象存储故障注入、孤儿对象扫描/重试队列。DBI-008 仍为 IN_PROGRESS。


### DBI-008 — 研究文件上传链补偿（2026-12-18）
- 发现：`researchRouter.importFile` 原先先上传对象，再独立插入 `stored_files`，最后调用 `addSource` 插入 `research_sources`。任一数据库步骤失败都会留下对象或元数据半成品。
- 修改：把 research owner 锁定校验、`stored_files` 插入和 `research_sources` 插入合并进同一个数据库事务；事务失败交由 `persistWithUploadCompensation` 处理。提交结果不明确时，跨 `research_sources` 与 `visual_assets` 检查对象 key 引用，引用查询失败时保留对象。
- 代码提交：`8d7f9f121b5c3155bfce55f46b4f49e15ec730ea`、`1a67bbc046063086db771df1a31c6cf6c9cfa490`。
- 风险：清理失败当前通过服务端日志记录，尚无持久化 orphan-cleanup 队列；真实对象存储故障注入未执行。
- 验证：代码提交触发 Run #93（`50209889526`）与 Run #94（`50209913227`）：#93 在容器初始化阶段取消，#94 首次执行未能完成容器初始化；已对 #94 job `154851604781` 发起重跑，当前 run 为 pending。此前 Run #86 仅验证更早的代码，不能代替本次变更验证。


### NOVEL-AUDIT — 小说领域模型与创作闭环专项审计（2026-12-18）
- 状态：AUDIT_COMPLETED / DESIGN_REQUIRED；本轮没有修改业务代码，也没有进行实际业务测试。
- 审计范围：仅限 AI 小说产品；明确排除通用多 Agent DAG 平台、跨领域 Agent 调度、通用资源配额和工作流模板市场。小说专业角色仅作为创作流程中的职责分工。
- 已静态核对：db/schema.ts、api/novel-router.ts、api/chapter-router.ts、api/novel-context.ts、api/foreshadowing.ts、章节/Canon/剧情页面及既有产品能力盘点。
- 主要结论：
  1. 当前有 18 张核心表，创意研究、小说档案、人物、规则、章节、候选正文、版本、Canon、事件、伏笔和视觉资产均有基础实现。
  2. 小说知识模型缺少 Canon 事实版本、有效时间/记录时间、supersedes、retcon、人物知识状态和状态历史；人物 knowledge/state 聚合字段与章节级 Canon 动态事实的权威关系需要明确。
  3. 故事结构模型缺少卷、主线/支线、人物弧线、冲突线、场景及其与章节的结构化关联；当前 Plot 页面“卷章骨架”实际是章节列表。
  4. 创作生命周期已具备章节合同 → 候选正文 → 作者接受/拒绝 → Canon 提取 → Canon 逐项审批 → 作者批准正文的基础链路，并有版本基线与章节预留保护；但没有独立文学质量报告、段落级修改/复检、全书质量分析和已批准内容的修订影响分析。
  5. 上下文已做章节顺序过滤、作者秘密标记和角色知识变更区分；但仍是固定条数/字符预算，缺少可解释检索、POV 可验证过滤、结构化分区预算与 ContextSnapshot。当前对序列化上下文字符串首尾截断，存在结构化内容被截断的风险。
- 新增专项报告：docs/product/NOVEL_DOMAIN_MODEL_AUDIT.md。
- 已校准产品路线图：docs/product/PRODUCT_CAPABILITY_AUDIT_AND_ROADMAP.md 新增第 10 节，明确小说产品边界并以 NOVEL-AUDIT 报告为后续领域规划依据。
- 后续任务顺序：NOVEL-001 静态档案/动态状态契约 → NOVEL-002 Canon 版本/Retcon 契约 → NOVEL-003 故事结构契约 → NOVEL-004 角色知识/时间模型 → NOVEL-005 上下文检索与快照 → NOVEL-006 章节/场景结构 → NOVEL-007 章节质量审查 → NOVEL-008 修订影响分析 → NOVEL-009 连续章节生产 → NOVEL-010 全书质量报告 → NOVEL-011 创作工作区重构。
- 本轮提交：
  - 3e3881e20df583ff9cc774f6e9afc99172a5c974 — 新增小说领域模型专项审计。
  - 2a2335a1a7c1b8ac5a2b851af6b1dda30e9f62a8 — 校准产品路线图边界。
- 验证边界：文档内容和远程文件已通过 GitHub 写入；未运行 TypeScript、Vitest、build、数据库迁移、真实模型调用、浏览器或生产数据测试。不得将本轮审计标记为业务功能已完成。


### NOVEL-PLAN-V2 / NOVEL-001A — 重写任务计划并启动人物状态边界优化（2026-12-18）
- 状态：NOVEL-001 IN_PROGRESS；NOVEL-001A UI 语义修正已提交，尚未做代码验证。
- 旧任务设计处理：原 docs/product/PRODUCT_CAPABILITY_AUDIT_AND_ROADMAP.md 中包含通用 Agent 平台、多 Agent DAG、跨领域调度和资源配额等错误范围；其旧排期正文已整体替换为索引页，不再作为有效任务设计。历史工程执行记录保留，不做历史提交删除。
- 新唯一计划：docs/product/NOVEL_IMPLEMENTATION_PLAN.md。后续小说功能任务、优先级、依赖和状态以该文件为唯一准据。
- 新领域契约：docs/product/NOVEL_001_CHARACTER_STATE_CONTRACT.md。
- 产品边界：仅建设 AI 小说创作产品；小说专业角色属于业务流程职责。底层 workflow run、lease、fencing、取消/恢复、日志和错误处理作为可靠性基础保留。
- 已核实人物语义问题：characters.knowledge/state 被保存但 buildNovelContext/contextText 不将其注入正式上下文；正式动态状态和角色知识来自已批准章节的 canon_facts/canon_changes。原人物页面却显示“当前知道什么/当前状态”，说明文字容易误导。
- 已实施 UI 修正：人物页面明确区分稳定设定、作者秘密、知识备注、状态备注；说明动态状态和角色认知以已批准章节正史事实为准。没有删除字段、迁移数据或改变 API/Canon 逻辑。
- 提交：
  - 0b6a39ecffa591930b0dbe0696085b7b51fcecf5 — 新版小说产品唯一实施计划。
  - d114c1a6ae8ba6b4341e0a4ae3833e46a53ad325 — NOVEL-001 人物状态契约。
  - e57577625ed7c93375e1d48eb5a2846b21e20cb9 — 人物页面状态/知识语义修正。
  - 969bd72c468aa8efffc6af16b2a2a37a58d07120 — 移除旧版任务设计并改为计划索引。
- 后续：继续 NOVEL-001B，审计所有人物数据读取、写入、候选审批和提示词路径；随后按契约决定是否需要 API/数据模型调整。
- 验证边界：本轮尚未运行 lint、typecheck、Vitest、build 或浏览器检查；未进行真实模型/业务端到端测试。不能将 NOVEL-001 标记为完成。


- 补充提交：bafb4e745845764e272ae1aaab1106de61fc2872 — 从源码审计报告移除已被取代的旧任务依赖图与排期，统一指向 NOVEL_IMPLEMENTATION_PLAN.md。
- 计划状态细化：NOVEL-001A UI 语义纠正标记 IMPLEMENTED / NOT VERIFIED；NOVEL-001B 全链路读写审计进入 IN_PROGRESS。NOVEL-001 整体仍未完成。


### NOVEL-001B — 人物数据全链路读写审计（2026-12-18）
- 状态：AUDIT_COMPLETED；NOVEL-001 整体仍 IN_PROGRESS。该状态仅表示源码路径盘点完成，不代表代码验证或业务验收。
- 审计基线：`4c80f4becc1f10713a88d146d8cc7228749bb903`（分支当前 HEAD 以实际提交记录为准）。
- 静态核对：`db/schema.ts`、`api/novel-router.ts`、`api/novel-context.ts`、`api/chapter-router.ts`、`src/pages/studio/CharactersPage.tsx`、`src/pages/studio/CanonPage.tsx`。
- 核心结论：
  1. `characters` 是人物基础档案存储；AI 完整蓝图与 `generateBible` 写入 candidate；作者手工新建默认 confirmed；人物页支持单项确认，`approveBlueprint` 支持蓝图级批量确认。
  2. `knowledge/state` 虽有 Schema、API、生成和编辑路径，但 `contextText()` 明确排除它们；它们不构成正式人物状态/角色知识。
  3. 正式人物状态/知识通过章节提取形成 `canon_changes`，作者逐项审批后写入 `canon_facts`；角色关联保存在 `canon_changes.characterId`，通过 changeId join 还原。
  4. Canon change 审批不等于章节批准；只有来源章节状态为 approved，事实才被 `buildNovelContext` 加载进入后续上下文。
  5. secret 独立作为作者保密设定输入，不等于角色知情；knowledge facts 携带 characterId。
- 发现的后续设计风险：
  - Canon 提取通过 characterName 匹配唯一 confirmed 人物；重名/模型名称偏差会 fail-closed，安全但脆弱。后续应考虑受约束的人物 ID 绑定。
  - 当前缺少动态状态投影、故事有效时间、获知时间、Retcon/supersedes；由 NOVEL-002/004 承接。
  - 人物单项确认复用 saveCharacter，档案编辑与状态迁移耦合；列为后续 API 收敛候选。
- 新增报告：`docs/product/NOVEL_001B_CHARACTER_DATA_FLOW_AUDIT.md`。
- 本轮未修改业务 API/Schema/数据库或 Canon 审批行为；未运行 lint、typecheck、Vitest、build、数据库迁移、真实模型调用、浏览器或端到端测试。
- 下一步：进入 NOVEL-001C，定义作者主动修订正式人物状态的操作、审批、来源、版本和兼容契约；不得双写 `characters.state/knowledge` 与 Canon。


### NOVEL-001C — 作者修订正式人物状态契约（2026-12-18）
- 状态：DESIGN_COMPLETED / IMPLEMENTATION_DEFERRED_TO_NOVEL-002；NOVEL-001 整体仍 IN_PROGRESS。
- 新增设计：`docs/product/NOVEL_001C_AUTHOR_CANON_REVISION_CONTRACT.md`。
- 明确区分三种作者意图：新增事实、修正历史事实（Retcon）、纠正当前状态投影；禁止无时间/来源的直接覆盖当前人物状态。
- 定义作者修订候选、审批状态机、Canon 版本冲突保护、supersedes 关系、修订原因、故事有效时间、角色知识隔离和下游影响分析要求。
- 重要实现约束：当前 `canon_changes.chapterId` 为必填，不能伪造章节来源来复用章节提取路径；必须由 NOVEL-002 设计独立作者来源表达和兼容迁移。
- 本轮只形成领域契约，没有修改 Schema/API/数据库或业务页面；未运行测试、lint、typecheck、build、模型调用或端到端验收。
- 下一步：NOVEL-002 统一设计 Canon 事实身份、版本、有效时间、来源、supersedes/Retcon 与历史数据兼容策略，再实施作者修订入口。


### NOVEL-001B-FIX / NOVEL-002A — Canon 人物 ID 绑定修复与生命周期契约（2026-12-18）
- NOVEL-001B 状态：IMPLEMENTED / NOT VERIFIED；NOVEL-001 整体仍 IN_PROGRESS。
- 代码问题：Canon 提取结果原先输出 `characterName`，服务端按姓名查找 confirmed 人物；重名会拒绝，模型名称变体/改名也会造成不稳定绑定。
- 代码修改：
  - `api/chapter-contract.ts` 新增 `canonExtractionSchema`，人物变更输出数字 `characterId`，非人物变更输出 null。
  - 新增 `hasValidCanonCharacterBindings`：人物状态/知识必须引用 confirmed ID；其他类型不允许携带人物 ID。
  - `api/chapter-router.ts` 提示词要求模型使用上下文提供的数字 ID，服务端校验后直接写入 `canon_changes.characterId`，移除按姓名二次匹配。
  - `api/chapter-contract.test.ts` 新增 Schema 和绑定规则测试用例；只新增用例，未执行。
- 审计报告已追加修复说明：`docs/product/NOVEL_001B_CHARACTER_DATA_FLOW_AUDIT.md`。
- 相关提交：
  - `041e4309f4601688c25100b00a9438a5563faafb` — Canon 提取契约与 ID 绑定校验。
  - `eae52d7b02d4914197541807d939a6d6ff743e7d` — ID 绑定测试用例。
  - `6c9195067c0cf06f0fb1d84a6f3b5b0c1bb9d8e6` — Canon 提取流程接入 ID 绑定。
  - `ca09fa97fea9e52e6354ec0b8dbef504172b4b7c` — 更新人物链路审计。
- NOVEL-002A：新增 `docs/product/NOVEL_002_CANON_LIFECYCLE_CONTRACT.md`，定义 factKey/revision、Canon 版本、故事有效时间与系统记录时间、来源类型、Retcon/supersedes、审批事务、上下文投影及历史迁移方案。
- NOVEL-002 状态：IN_PROGRESS（仅 002A 设计完成；Schema 迁移、历史回填、审批事务、上下文投影和作者入口均未实施）。
- 验证边界：未运行 Vitest、TypeScript、lint、build、数据库迁移、模型调用或端到端业务验收。代码和测试用例已推送，但仍为 NOT VERIFIED。


- 追加静态复核：提取提示词中展示给模型的人物列表也收敛为 `status === confirmed`，避免候选人物 ID 被模型误选后再由服务端拒绝；测试用例补充覆盖 `knowledge` 绑定分支。未执行测试。


### NOVEL-002B — Canon Schema 增量迁移与兼容元数据写入（2026-12-18）

- 状态：IMPLEMENTED / NOT VERIFIED；NOVEL-002 整体仍 IN_PROGRESS。
- 源码基线：分支 `fix/canon-approval-concurrency`，起始 HEAD `67296fbd1fda3032aec94b07be76417a95f0b364`。
- 静态核实：
  - `novels` 原先没有作品级 Canon 版本。
  - `canon_changes.chapterId`、`canon_facts.chapterId/changeId` 均为必填；`canon_facts.changeId` 已有唯一索引。
  - 当前 Canon 审批在事务中锁定 change 与 chapter，批准后写入 canon_facts；上下文仍按已批准章节过滤。
  - Drizzle 使用 MySQL migration journal，现有迁移采用 SQL 文件 + `--> statement-breakpoint`。
- Schema/迁移：
  1. `novels.canonVersion` 新增默认 1 的作品级版本字段。
  2. `canon_changes` 新增 `sourceType/baseCanonVersion/validFrom/targetFactId/revisionReason`。
  3. `canon_facts` 新增 `factKey/revision/sourceType/validFrom/validUntil/sourceAnchor/supersedesFactId/revisionReason/recordedAt/approvedAt/approvedBy`。
  4. 新增 `0012_canon_lifecycle_metadata.sql` 并登记 migration journal。
  5. 迁移对历史 Canon 行做章节归属 fail-closed 预检；历史事实逐条生成 `legacy:<id>`，revision=1，不根据相同标题/内容合并。
  6. 历史 validFrom 以来源章节 number 作为兼容锚点；sourceAnchor 标记 migration chapter 来源。该值不是精确故事时钟。
  7. 新提取候选写入 sourceType、baseCanonVersion、validFrom；批准时写入 factKey、revision、sourceAnchor、recordedAt、approvedAt、approvedBy。
  8. 新增 fact revision 唯一索引与 supersedes 查询索引；未提前开放 chapterId nullable，也未添加自引用外键或收紧新元数据约束。
- 主要文件：`db/schema.ts`、`db/migrations/0012_canon_lifecycle_metadata.sql`、`db/migrations/meta/_journal.json`、`api/chapter-router.ts`、`docs/product/NOVEL_002_CANON_LIFECYCLE_CONTRACT.md`、`docs/product/NOVEL_IMPLEMENTATION_PLAN.md`。
- 提交：
  - `9b3bc515aa34db1b4ac9b597e1e6e53f8c623334` — Schema 增加 Canon 生命周期字段。
  - `7a340993d7e79a1cb84ad60af2c743e2c07fd0fd` — 新增 0012 迁移。
  - `9a5f8879a3b9a614643e91206e10576003acb581` — 迁移增加孤儿章节归属 fail-closed 预检。
  - `fa5de05e1169fee168ccaa8f22565798901179d5` — 登记 migration journal。
  - `934da3bb71c82abcb8be5a986226af367f433c7d` — 新候选与批准事实写入生命周期元数据。
  - `fa68bdfb49195cd8d3d46df2b027a48da027ff08` — 更新小说实施计划。
  - `3e84e5402918cd82606d88c62564c055cb929f2d` — 更新 Canon 生命周期契约实施状态。
- 验证边界：仅完成静态源码核对与 GitHub 文件提交；未执行 migration、Vitest、TypeScript、lint、build、CI、数据库数据检查或业务验收。状态不得提升为 VERIFIED/ACCEPTED。
- 未完成/风险：
  - 迁移尚未在 MySQL 8.4 空库和历史数据副本执行；SQL 方言、索引和回填结果仍待验证。
  - 当前新元数据列暂时允许 NULL，以兼容历史与分阶段发布；后续需要完成迁移验收后再决定收紧。
  - `canonVersion` 目前已持久化并记录候选基线，但审批事务尚未锁定 novels 并校验/递增该版本；由 NOVEL-002C 完成。
  - `targetFactId/supersedesFactId/revisionReason` 仅建立字段与索引，尚未启用 Retcon 业务行为。
  - 当前历史 factKey 是逐行身份，不代表语义去重；相同内容可能仍是不同事实。
- 下一步：NOVEL-002C 审批事务升级——锁定 novel、比较 baseCanonVersion、校验目标事实和 Retcon 链、原子写入事实版本并递增 canonVersion；保持章节版本基线和 workflow fencing 保护。


- 迁移预检加固：额外校验 Canon change/fact 与 chapter、novel、owner 的一致性，并校验 fact.changeId 必须精确关联同一 novel/chapter/owner 的 Canon change；任何孤儿或跨归属记录都会在 schema 变更前 fail-closed。对应提交：`719d6c68db080c225b1eec1f7d09705a3e1d4729`。


### NOVEL-002C — Canon 版本并发审批与 Retcon 守卫（2026-12-18）

- 状态：第一阶段审批事务代码已实现 / NOT VERIFIED；NOVEL-002 整体仍 IN_PROGRESS。
- 源码基线：远程分支 `fix/canon-approval-concurrency`，本阶段起始 HEAD `533d31676313a52066cc6397406065b5605df05c`。
- 修改文件：`api/chapter-router.ts`。
- 审批事务改造：
  1. 按 `novels -> canon_changes -> chapters -> target canon_facts` 顺序加锁，以作品行作为跨章节 Canon 审批串行化点。
  2. 批准前校验候选 `baseCanonVersion` 与作品当前 `canonVersion`；旧基线明确返回 CONFLICT。
  3. 原有章节 `baseVersion` 校验保留；Canon 审批不等于正文批准的状态边界保留。
  4. 新事实写入、候选状态变更和作品 `canonVersion` 递增在同一事务中执行。
  5. 同一提取 workflow、同一作品和章节下的 pending 兄弟候选在一次审批后同步重基线；其他批次不自动重基线，避免静默覆盖其他候选期间的正史变更。
  6. 拒绝候选不递增 Canon 版本。
- Retcon 审批守卫：
  - 仅允许 `author_revision` 来源并要求 `targetFactId` 与非空 `revisionReason`。
  - 目标事实必须属于当前作品和用户，具备 factKey/revision/sourceType，类型与人物绑定一致，来源候选已批准。
  - 目标事实已有 superseding 后继时拒绝重复修订。
  - 新版本继承目标 factKey、revision + 1，并记录 supersedesFactId/revisionReason；旧事实不原地覆盖。
- 代码提交：
  - `40b3f485ef1d7b2dbf33f91f8b1ad8eb6aeb38cf` — 作品级 Canon 版本锁与审批冲突检查。
  - `f4ac697d332d3a3fc4468aa5bb2d95c04392e6a8` — 加固 Retcon 目标归属、类型和人物一致性，并保留已审批候选原始版本基线。
- 设计/实现边界：作者修订候选创建 API/UI 尚未实现；`canon_changes.chapterId` 仍必填；本轮不能宣称完整 Retcon 工作流已交付。派生投影失效、NOVEL-002D 上下文过滤和 NOVEL-008 影响分析仍待后续任务。
- 验证边界：未运行测试、TypeScript、lint、build、数据库迁移、CI 或业务验收。所有改动均为 IMPLEMENTED / NOT VERIFIED。
- 下一步：继续静态审查并补齐事务边界的测试用例（只编写不执行）；随后实现 NOVEL-002D 的 Canon 有效事实投影，完成后再设计 NOVEL-002E 作者新增/修订入口。

- 后续边界加固提交：`c1641e6eaf1c7244bc9ff48621e5d91e8a150add` — Retcon 继承目标事实原始 `validFrom`，目标缺失故事时间锚点时拒绝审批，避免修订悄然改写事实发生时间。

- 追加人物归属加固提交：`fc2df17b233e8df1651a3bf32e2b58f5e1b5cc92` — 审批时重新校验人物仍属于当前作品且状态为 confirmed；人物状态/知识必须绑定角色 ID，其他事实类型禁止绑定；锁定人物行防止并发状态变更。

- 2026-12-28 追加策略测试：`api/chapter-contract.ts` 新增 `hasCurrentCanonApprovalBase` 与 `canApproveCanonRetcon`，审批事务复用；`api/chapter-contract.test.ts` 新增基线和 Retcon 资格矩阵。提交 `c5485f1d`、`12ac3031`、`97714cef`。测试未执行。纯策略测试不等同真实 DB 并发集成验收，后续必须补充双事务审批/回滚/同批候选场景。


### NOVEL-002D — Canon 时间与 Retcon 上下文投影第一阶段（2026-12-28）

- 状态：章节来源事实投影代码已实现 / NOT VERIFIED；NOVEL-002D 未整体完成。
- 修改：`api/novel-context.ts`、`api/novel-context.test.ts`。
- 读取事实时保留生命周期元数据；目标章节 N 的兼容时间投影采用 `validFrom <= N` 且 `validUntil` 为空或 `validUntil > N`（validUntil 排他）；仍要求来源章节 approved。
- Retcon 旧事实只在替代版本的来源章节 approved 后退出上下文；替代章节未批准时旧事实保留，新事实不提前发布。
- `contextText()` 使用统一 `projectCanonFacts()` 决策结果，仅将最终有效事实发送给模型；完整诊断账本在 `buildNovelContext().canonProjection` 中提供，详见第二阶段记录。
- 测试新增三类：Retcon 来源章节未批准、Retcon 来源章节已批准、validFrom/validUntil 时间边界。测试未运行。
- 遗留：作者来源记录因 `chapterId` 必填尚未接入；账本目前仅内存、不持久化；真实 DB 集成验证和异常多后继数据修复仍待完成。
- 代码提交：`a9e162ad`、`87042cb2`、`c57def7a`、`0680058e`、`b75e5c31`。
- NOVEL-002C 同期新增纯策略函数和测试：`c5485f1d`、`12ac3031`、`97714cef`；仍需 DB 并发集成覆盖。

- 追加 Retcon 发布边界加固：`56841eeb`、`2036aa55` — 审批 Retcon 前要求目标事实来源候选和来源章节均已批准，防止对尚未发布事实进行修订。上下文投影修复 `3eceb765`，确保未发布替代事实不会提前隐藏旧事实；测试参数修正 `c21ef459`、`e1bae164`。以上均未执行测试。

- 最后静态类型边界修正：`adf29927` — Retcon 目标人物 ID 从其来源 `canon_changes.characterId` 传入策略函数（`canon_facts` 本身没有 characterId 列），避免错误地把人物绑定当成事实表字段。


### NOVEL-002D 第二阶段 — 可解释投影账本与 Retcon 链完整性（2026-12-28）

- 状态：代码和测试用例已提交 / NOT VERIFIED；NOVEL-002D 仍未整体完成。
- 修改：`api/novel-context.ts`、`api/novel-context.test.ts`、`docs/product/NOVEL_002_CANON_LIFECYCLE_CONTRACT.md`、`docs/product/NOVEL_IMPLEMENTATION_PLAN.md`。
- 新增纯投影函数 `projectCanonFacts()`：返回纳入事实、逐条投影决策账本和完整性错误。账本包含事实身份/版本/来源、来源章节、目标章节、替代关系、纳入/排除结果与原因。
- 事实读取不再通过 supersedingFact/supersedingChapter 的多后继 LEFT JOIN 过滤，避免多个后继产生重复行并由未批准分支错误影响旧事实判断。
- 投影规则：来源章节必须存在、已批准且早于目标章节；validFrom 必须是有效章节锚点且不晚于目标章节；validUntil 为排他边界；Retcon 后继必须 sourceType=author_revision、factKey 一致、revision 精确递增；后继链必须从已发布前序事实连续可达；多后继分叉、自环、循环、目标缺失、版本/事实身份不一致均 fail-closed。
- A→B→C 不允许 C 越过未发布的 B；多后继分叉时保留最后一个无歧义前序事实，不任意选取后继。
- 完成投影后才应用 240 条上下文上限，超出项在账本标记 context_fact_limit_reached。
- 当前诊断 reason：source_chapter_missing、source_chapter_not_approved、source_chapter_after_target、valid_from_after_target、valid_until_reached、invalid_or_missing_temporal_metadata、superseded_by_published_fact、superseded_predecessor_not_published、retcon_chain_integrity_error、retcon_branch_conflict、context_fact_limit_reached。
- `buildNovelContext()` 返回 `canonProjection`，可供内部诊断查看；`contextText()` 仅注入最终有效事实，避免将诊断账本噪声输入模型。该账本目前仅存在内存，不是持久化审计日志。
- 新增测试覆盖各类排除原因、多级链发布顺序、分叉、自环/版本异常和 240 条上限。测试仅编写，未执行。
- 静态审查边界：跨作品/owner 的 supersedes 目标不会进入当前 novel/owner 事实集合，因目标无法解析而被链完整性守卫拒绝；真实 DB 约束和历史脏数据仍待专门验证。
- 未运行 Vitest、TypeScript、lint、build、CI、数据库迁移或业务验收。不得标记 VERIFIED/ACCEPTED。
- 剩余：作者来源 Schema/API/UI、账本持久化与可复现快照、真实 MySQL 查询与并发集成测试、多级异常链的数据修复工具。


### NOVEL-002C — 真实审批事务并发集成测试代码（2026-12-28）

- 新增 `api/canon-approval.integration.test.ts`，复用现有 `RUN_DB_INTEGRATION_TESTS=1` 且配置 `DATABASE_URL` 的 MySQL 集成测试门控。
- 测试通过 `chapterRouter.createCaller(...).reviewCanon()` 调用实际 tRPC 审批事务，不是仅用 raw SQL 模拟业务逻辑。
- 场景：同一 novel 的两个候选使用相同 baseCanonVersion，并发批准；预期仅一个成功，另一个收到 CONFLICT；最终 novel.canonVersion 仅增加 1，候选状态为一条 approved/一条 pending，canon_facts 仅新增一条且关联成功候选；另覆盖 Retcon 目标事实来源章节未批准时通过实际 router 拒绝，并确认 Canon 版本、候选状态和事实数量不变。
- 测试代码已提交但未执行。没有启动 MySQL、没有运行 Vitest、没有验证数据库连接或迁移状态。
- 后续测试缺口：同 workflowRunId 兄弟候选重基线、事实插入/版本递增/候选状态的事务回滚、两个 Retcon 同时指向同一目标事实、目标章节未批准拒绝、人物状态并发变化等。

### NOVEL-002C — 审批事务边界与竞争场景补充（2026-12-28）

- 扩展 `api/canon-approval.integration.test.ts`，通过实际 `chapterRouter.reviewCanon()` 覆盖：
  1. 同一 Canon 基线的两个候选并发审批，仅一个成功；
  2. 同一 `workflowRunId` 的兄弟候选首条审批后重基线，第二条可继续审批；
  3. 不同 `workflowRunId` 的候选不被错误重基线，仍保持旧版本；
  4. 两个 Retcon 并发指向同一已发布事实，仅一个成功，最多生成一个后继版本；
  5. Retcon 目标事实来源章节未批准时拒绝审批，候选/Canon 版本/事实状态保持不变；
  6. 事务后续事件投影写入失败时，事实插入、Canon 版本递增和候选状态整体回滚。
- 回滚场景依赖严格 MySQL SQL mode：`canon_changes.title` / `canon_facts.title` 长度上限 255，`plot_events.title` 上限 200；使用 220 字符事件标题，在事实插入和版本更新之后触发事件投影字段长度错误。测试先检查 `@@GLOBAL.sql_mode` 包含 STRICT，避免在非严格模式下静默截断导致假阳性。
- 测试文件纳入现有 `api/**/*.test.ts` Vitest include 范围，并继续受 `RUN_DB_INTEGRATION_TESTS=1` + `DATABASE_URL` 双重门控。仅静态编写/审阅，未运行；未启动 MySQL。
- 清理逻辑覆盖本测试创建的 Canon 事实、变更、事件、workflow_runs、章节和作品数据。
- 本轮仍未运行 TypeScript、lint、build、Vitest、CI、迁移或业务验收。测试代码状态为 IMPLEMENTED / NOT VERIFIED。

### NOVEL-002E — 作者来源 Canon 静态审计与最小兼容模型决策（2026-12-28）

- 状态：STATIC_AUDIT_COMPLETED / DESIGN_DECISION_RECORDED / IMPLEMENTATION_NOT_STARTED。
- 审计基线：`fix/canon-approval-concurrency`，HEAD `4e541cf7c1f480a2569d98faa1038023ddc7eb6f`。
- 静态审计文件：`db/schema.ts`、`db/migrations/0012_canon_lifecycle_metadata.sql`、`api/chapter-router.ts`、`api/novel-router.ts`、`api/novel-context.ts`、`src/pages/studio/CanonPage.tsx`、`src/pages/studio/novel-types.ts` 及 NOVEL-002 文档。
- 结论：`sourceType` 虽含 `author_entry/author_revision`，但 `canon_changes.chapterId`、`canon_facts.chapterId`、`canon_changes.baseVersion` 均为必填；`reviewCanon` 无条件锁章节/校验正文版本，且审批白名单排除 author_entry；Retcon 目标必须有关联已批准章节；`projectCanonFacts` 无条件要求章节来源存在且 approved；Canon UI 无条件按章节版本判断 stale 并提供章节跳转。因此作者来源不是“尚缺按钮”，而是 Schema、事务、投影和 UI 多层不兼容。
- 读取链路：`novel.detail` 已按 novel/owner 获取全部 changes；事实读取按 novel/owner 查询并 LEFT JOIN change。无需伪造 chapterId；核心改造集中在审批、投影账本和 UI。
- 决策：采用来源分支模型，`chapterId` 在 changes/facts nullable，`baseVersion` 在 changes nullable。章节来源必须填 chapterId/baseVersion；作者来源两者必须 NULL。作者候选仍要求 baseCanonVersion、validFrom、owner、createdAt 和 changeId 来源关联；workflowRunId 对手工作者操作保持 NULL。
- 来源追溯：候选记录的 userId/createdAt/sourceType/changeId 与事实 approvedAt/approvedBy 构成当前单作者 owner 模型的 provenance；sourceAnchor 仅作可选来源说明，不作身份主键。未来多协作者的 createdBy/授权模型不提前混入本阶段。
- 时间规则：author_entry 必须由作者明确指定正整数 validFrom（当前按章节序号解释）；author_revision 继承目标事实 validFrom，不得改写原始生效时间。角色获知时间/POV 仍归 NOVEL-004。
- 审批规则：章节来源保留章节锁和 baseVersion；作者来源不锁章节，但仍锁 novel/change 并校验 baseCanonVersion。章节来源 Retcon 目标仍要求来源章节 approved；作者来源 Retcon 目标改为校验目标 change 已 approved、fact/change/novel/owner/sourceType 关联完整且无替代后继。
- 投影规则：章节来源继续要求章节存在且 approved；作者来源要求 chapterId NULL、来源候选 approved、审批元数据和 validFrom 完整，之后按 validFrom/validUntil 投影。ledger 的 sourceChapterId 改为 nullable，新增 sourceChangeId/sourceType，异常来源 fail-closed。
- 实施批次：002E-1 nullable Schema + 0013 迁移；002E-2 来源分支审批与 Retcon 守卫；002E-3 author_entry API/UI；002E-4 author_revision API/UI；002E-5 上下文投影与测试用例。每批独立静态审查、补用例、更新台账。
- 本轮只写入审计与设计文档，没有修改业务 Schema/API/UI，也未新增迁移。未运行 Vitest、TypeScript、lint、build、数据库迁移、CI、真实模型调用或业务验收。
- 遗留风险：0013 迁移尚未编写/执行；应用层来源组合校验尚未实现；现有纯策略函数与集成测试需扩展作者来源分支；作者来源上下文与 UI 尚未实现。

### NOVEL-002E-1 — Schema nullable 与 0013 迁移代码（2026-12-28）

- 状态：CODE_IMPLEMENTED / NOT_VERIFIED；未运行数据库迁移。
- 修改 `db/schema.ts`：Canon changes/facts 的 chapterId 改 nullable，Canon changes 的 baseVersion 改 nullable。
- 新增 `db/migrations/0013_canon_author_source_nullable.sql`：先做 fail-closed 数据关系预检，再 ALTER 三列；不修改历史数据。预检验证章节来源真实 chapter/novel/owner 关系、baseVersion 非空，作者来源不带伪章节/baseVersion，事实与 change 的 novel/owner/chapter/sourceType 关系一致。
- 更新 Drizzle migration journal，登记 idx=13。
- 002E-2 尚未实现来源分支应用校验。作者来源入口必须继续关闭，不能仅凭 nullable schema 就写入 author_entry/author_revision。
- 本轮没有运行 drizzle-kit、迁移、Vitest、TypeScript、lint、build、CI 或业务验收。


### NOVEL-002E-2 — Canon 审批事务来源分支（2026-12-28）

- 状态：CODE_IMPLEMENTED / NOT_VERIFIED。
- 修改：`api/chapter-contract.ts`、`api/chapter-contract.test.ts`、`api/chapter-router.ts`、`api/canon-approval.integration.test.ts` 及 NOVEL-002 文档。
- 审批策略拒绝来源字段矛盾：chapter_extraction 要求 chapterId/baseVersion；author_entry/author_revision 要求二者及 workflowRunId 均 NULL，且 baseCanonVersion/validFrom 有效；author_entry 禁止 Retcon 元数据，author_revision 必须有目标和修订原因；migration 不作为新候选审批来源。
- 审批仍锁 novel/change；仅章节来源锁 chapter 并校验正文版本。两类来源均在同一事务校验 Canon 基线、审批候选、写入事实并递增 canonVersion。
- Retcon 目标按来源分支校验：章节来源要求章节 approved；作者来源要求来源候选 approved、事实/候选/作品/owner/sourceType 关联一致且审批元数据完整。其他 Retcon 完整性守卫继续生效。
- 作者来源事实不伪造 chapterId，validFrom 使用作者明确锚点；作者来源 event 的 plot_events 派生暂缓到 002E-5，待上下文查询按 validFrom 过滤后再接入。
- 作者新增/修订候选创建 API/UI 仍未开放；本批不代表端到端作者编辑功能交付。
- 未运行 Vitest、TypeScript、lint、build、CI、数据库迁移或业务验收。


### NOVEL-002E-3 — 作者新增事实 API/UI（2026-12-28）

- 状态：CODE_IMPLEMENTED / NOT_VERIFIED。
- 新增 `authorCanonEntrySchema` 与 `chapter.createCanonEntry`；作品锁保护 Canon 基线，候选不自动写入事实或递增版本。
- CanonPage 新增作者新增表单；按来源区分章节版本 stale 与 Canon 版本 stale。
- 作者来源 event 类型暂不开放，待上下文事件时间线支持 validFrom。
- 新增策略/集成测试用例；未执行任何测试、lint、typecheck、build、数据库迁移或业务验收。


### 2026-12-28 — NOVEL-002E-4 作者修订入口

- 新增作者修订候选 schema/API/UI，目标事实必须是已批准、仍有效且尚未被替代的当前版本。
- 服务端继承 factKey、revision+1、kind、characterId、validFrom；修订原因必填；候选 pending，不直接发布或递增 Canon 版本。
- 创建事务锁顺序与审批保持一致，章节来源目标要求来源章节已批准，作者来源目标校验来源字段组合和审批元数据。
- 增加输入契约测试与 DB 集成测试源码（字段继承、已替代目标拒绝）；未运行测试、lint、typecheck、build、迁移或业务验收。状态 CODE_IMPLEMENTED / NOT_VERIFIED。

- 补充同一目标事实的 pending 修订去重守卫：作品级锁内检查待审批候选，重复提交返回 CONFLICT；集成测试仅补源码，未执行。


### 2026-12-28 — NOVEL-002E-5 作者来源投影

- 上下文投影已按章节来源/作者来源分支；作者来源校验候选批准、来源字段、owner/novel、validFrom 与事实审批元数据。
- ledger 支持空 sourceChapterId 和 sourceChangeId；validFrom/validUntil 故事时间边界及 Retcon 链门控统一处理。
- 作者事件通过 Canon 事实进入独立事件提示词片段，不写入虚假的 chapter-scoped plot_events。
- 补充投影与集成测试源码，未运行自动化验证、类型检查、lint、build 或迁移。状态 CODE_IMPLEMENTED / NOT_VERIFIED。

- 增加作者知识的 storyChapter 与作者来源伏笔提示词投影，避免 chapterId=NULL 的作者事实在知识/伏笔专用上下文中丢失时间锚点。

- PlotPage 已显示作者正史事件和作者正史伏笔；作者来源不再只存在于模型提示词，页面也不将其伪造为 plot_events 章节记录。

- 完成建档/蓝图生成链路已纳入作者 Canon 事件，PlotPage 也展示作者正史事件和伏笔，避免仅更新模型上下文而遗漏产品页面与前置校验。


### NOVEL-002E-6 — 作者 Canon 事件下游消费者静态审计（2026-12-28）

- 状态：CODE_IMPLEMENTED / STATIC_AUDIT_COMPLETED / NOT VERIFIED。
- 审计范围：小说详情数据契约、剧情工作台、创作定位概览、首批章节合同生成、章节正文上下文入口及传统 plot_events 查询消费者。
- 发现并修复：创作定位概览原先仅统计 `data.events`，导致已批准作者 Canon event 不计入剧情事件数量；改为统计统一 `canonProjection.facts` 中仍有效的作者 event。
- 加固展示来源：PlotPage 与 NovelOverviewPage 改为消费 `data.canonProjection.facts`，不再直接从原始 `data.facts` 手工判断审批字段，避免页面绕过投影器的来源归属、审批元数据、Retcon 链完整性守卫。仅展示未被关闭的当前作者事件/伏笔。
- 确认：`novel.detail` 返回 `buildNovelContext` 的原始 facts 与 `canonProjection`；`completeFullProject` 使用统一投影结果纳入作者事件；`contextText` 使用统一投影结果注入模型。传统章节事件仍保留在 `plot_events`，作者 Canon 事件不伪造章节 ID。
- 本轮没有执行测试、TypeScript、lint、build、迁移或业务验收；仅完成源码读取、静态核对与代码提交。
- 后续：继续审计作者知识、人物状态、世界规则和伏笔在各写作入口中的时间/POV过滤；随后审计章节批准后派生投影与缓存失效。



### NOVEL-002E-7 — 人物知识、世界规则与伏笔下游消费者审计（2026-12-29）

- 状态：CODE_IMPLEMENTED / STATIC_AUDIT_COMPLETED / NOT VERIFIED。
- 审计报告：`docs/product/NOVEL_002E_7_DOWNSTREAM_CONSUMER_AUDIT.md`。
- 审计范围：`api/novel-context.ts`、`api/chapter-router.ts`、`api/novel-router.ts`、`api/novel-context.test.ts`、`db/schema.ts`。
- 人物知识与状态：动态数据由已批准 Canon 事实驱动，人物 ID 绑定保留；可变聚合字段 `characters.knowledge/state` 不进入动态状态上下文。章节合同、正文生成和 Canon 提取入口均调用统一 `contextText`。当前缺少 POV 的稳定 characterId 绑定，尚不能做硬性的当前视角知识白名单过滤，归入 NOVEL-004。
- 世界规则：confirmed `world_rules` 作为静态基础规则；动态 `world_rule` 事实由统一 Canon 投影按故事时间与 Retcon 过滤。首批六章蓝图此前未传入作者维护的动态世界规则，本轮已补齐。
- 伏笔：传统 `foreshadowings` 与作者 Canon `foreshadowing` 分表、分生命周期。传统表支持状态/回收管理，作者 Canon 伏笔当前只读；本轮没有错误地按标题合并或伪造生命周期字段。首批六章蓝图此前遗漏两类活动伏笔，本轮已分别纳入。
- E7-01 修复：`completeFullProject` 现在拒绝仍含 candidate 人物/规则的项目；模型输入只使用 confirmed 人物和基础规则，并增加统一投影后的作者人物状态、角色知识、世界规则、作者伏笔及传统活动伏笔；返回的 eventCount 采用合并事件时间线。
- E7-02 修复：章节级 `contextText(context, chapterId)` 若无法在快照中找到目标章节立即失败，不再将 target 退化为 undefined 并重新投影全时间线；新增测试源码覆盖。
- Commit：
  - `e07323ae1ba9af34a7010d1a827d28dc5ca169b3` — 首批章节蓝图补齐 Canon 与伏笔消费者。
  - `8e2ce2684105c7f110b1cefe90dd8172a6ec7d7e` — 蓝图静态规则集合排除“正史补充”，保持时间线事实分区。
  - `533cb7dbd728151c8bacd6bee092c1baff8f91ab` — 章节上下文目标缺失时 fail-closed。
  - `1ffb7b45206c8d7392e6a8b0ce99f2749427349d` — 新增缺失目标章节测试源码。
  - `d145cd2db908deb873f4aa2e5a20a1a6fe59e254` — 新增 E7 审计报告。
- 未运行 Vitest、TypeScript、lint、build、CI、数据库迁移、真实模型调用或业务测试；不得将静态审计记为运行验证。
- 遗留：NOVEL-004 POV 知识过滤；传统与作者 Canon 伏笔生命周期统一设计；传统活动伏笔 120 条预取上限及上下文预算专项审计。
- 下一步：先设计伏笔统一身份/状态/回收契约，再进入 Canon 版本变化后的派生数据、缓存和上下文快照失效审计。


### NOVEL-002E-8 — 伏笔生命周期统一契约与上下文召回审计（2026-12-29）

- 状态：STATIC_AUDIT_COMPLETED / COMPATIBILITY_CONTRACT_RECORDED / PARTIAL_CODE_FIX / NOT VERIFIED。
- 新增 `docs/product/NOVEL_002E_8_FORESHADOWING_LIFECYCLE_CONTRACT.md`，记录传统伏笔与作者 Canon 伏笔的差异、统一投影字段契约、命名空间身份、状态映射边界、禁止自动去重原则及分阶段实施方案。
- E8-01：修复章节级传统伏笔查询先 `limit(120)`、后按章节时间过滤的问题。现在 SQL 先限定来源为目标章节之前已批准章节，再排序并限量；近期未来伏笔不会挤掉当前章节可见的旧伏笔。
- 统一模型保持双来源权威：传统状态机继续由 `foreshadowings` 管理；Canon 仅报告当前/被替代/不在时间范围的投影状态，不把 validUntil 或 Retcon 误判为回收。
- 遗留：55,000 字符上下文预算的二次截断；传统伏笔无 sourceChapterId 时的章节级可见性策略；只读统一投影适配器与召回账本尚未实现。
- 本轮仅源码静态修改与文档提交；未运行 Vitest、TypeScript、lint、build、CI、数据库迁移、真实模型调用或业务验收。


### NOVEL-002E-8 第二阶段 — 统一投影、来源均衡预算与召回账本（2026-12-29）

- 状态：CODE_IMPLEMENTED / STATIC_AUDIT_COMPLETED / NOT VERIFIED。
- 代码：`api/novel-context.ts` 新增 `buildForeshadowingProjection()`，输出 namespaced identity、logicalKey、sourceType/sourceRecordId、故事埋设锚点、预期/实际回收、回收条件/结果、lifecycleModel、managedStatus、Canon revision 与 provenance。
- 页面：`PlotPage` 改为消费 `data.foreshadowingProjection.items`；传统记录仍可编辑，作者 Canon 仍只读；detail 管理投影保留 paid_off/abandoned 终态记录。另返回独立的 `foreshadowingContextProjection`，页面预算提示读取实际模型召回账本，不以无限制管理投影冒充模型入选结果。
- 蓝图：`completeFullProject` 改为将统一伏笔投影传给首批六章合同生成，不再将作者 Canon 与传统伏笔拆成两个独立字段。
- 章节上下文：`contextText` 与蓝图复用同一投影函数；模型只接收标准化 items，不接收内部 priority 和完整诊断 ledger。
- 召回：12,000 字符子预算；传统与 Canon 来源各预留一半初始容量，剩余容量按确定性优先级二次填充。ledger 记录每条候选纳入/排除及字符数；页面提示预算未纳入数量。
- 测试源码：覆盖 namespaced identity、Canon 不伪造生命周期、预算排除、无来源章节过滤、来源预算公平、终态记录仅在管理视图可见。未执行。
- 风险边界：全局 `clip(..., 55_000)` 仍可能对整体 JSON 做二次裁剪；未更改全局 token/字符预算。
- 未运行 Vitest、TypeScript、lint、build、CI、数据库迁移、模型调用或业务验收。


### 2026-12-31 — NOVEL-002E-8 E8-4 领域契约冻结（第一提交）

- 状态：DESIGN_RECORDED / IMPLEMENTATION_PENDING / NOT VERIFIED。
- 新增契约：`docs/product/NOVEL_002E_8_4_FORESHADOWING_LINK_AND_PAYOFF_CONTRACT.md`。
- 明确三层身份：传统记录 `legacy:<id>`、Canon 版本 `canon:<factId>`、Canon 逻辑身份 `factKey`。只有作者显式确认才建立跨来源关联；不做标题/描述/hash 自动去重。
- 关联历史采用独立记录和 active/revoked 状态；撤销不物理删除。关联两端必须属于同一 novel/user，Canon 端必须是已批准的 foreshadowing 且版本链完整。
- Canon 实际回收采用 append-only payoff lifecycle events。Retcon 不自动撤销回收；撤回必须新增并审批 `payoff_retracted` 事件，旧事件始终保留供审计。
- 传统 `foreshadowings` 状态仍由传统表权威维护；Canon payoff 由事件权威维护；关联不会自动同步两端状态。
- 后续拆分 E8-4A（schema/迁移预检）、E8-4B（关联 API）、E8-4C（回收事件 API/投影）、E8-4D（管理视图）、E8-4E（并发与历史兼容测试）。
- 当前只提交领域契约，未改 schema/API/UI，未新增或执行迁移，未运行 Vitest、TypeScript、lint、build、CI 或业务验收。
- Commit：`3020e4d54c193901cb77cb9f1435d1d97843e06f`；后续计划文档提交见分支最新记录。

 
### 2026-12-31 — NOVEL-002E-8 E8-4A：关联与回收事件 Schema（第二阶段提交）

- 状态：SCHEMA_IMPLEMENTED / NOT VERIFIED；迁移未执行，API/UI 未实现。
- `db/schema.ts` 新增 `foreshadowingLinks`：保存 legacy record ID、Canon factKey、作者确认时的 canonFactId、active/revoked 状态、原因及操作者审计字段。
- `db/schema.ts` 新增 `canonForeshadowingEvents`：保存 payoff_recorded/payoff_retracted/abandoned、依据的 Canon 版本、故事章节 ID/章节号快照、note、supersedesEventId 和 pending/approved/rejected 审批状态。
- 新增加法迁移 `db/migrations/0014_foreshadowing_links_and_payoff_events.sql`，仅创建新表与查询索引；不迁移或猜测关联历史数据，不更改既有表/状态。
- `db/migrations/meta/_journal.json` 增加 idx=14。
- 并发边界：MySQL 无可移植 active-only 部分唯一索引；后续 API 必须锁 owning novel 并在事务中检查 legacy 与 Canon logical key 两端的 active link，再插入。当前 schema 本身不保证 active 唯一性，API 未完成前不得开放写入。
- 提交：
  - `7e4e5808477ac60ffb642e64a9480b2b62db02ff` — schema。
  - `9cfe992e63b077174a2bdcdc4892a46d414d441d` — 0014 migration。
  - `08c20685db107f35aa22752212ceed2a59608412` — migration journal。
- 文档已更新 E8-4 契约与实施计划。未执行 drizzle-kit、Vitest、TypeScript、lint、build、CI、数据库迁移或业务验收。
- 下一步：E8-4B 在 novel 行锁事务内实现关联/撤销 API，验证两个端点的 novel/user、Canon kind、审批元数据、factKey 与完整 Retcon 链；E8-4C 实现 payoff event 提交、审批、撤回和 fail-closed 事件链投影。
