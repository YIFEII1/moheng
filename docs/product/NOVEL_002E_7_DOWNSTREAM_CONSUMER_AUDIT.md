# NOVEL-002E-7 人物知识、世界规则与伏笔下游消费审计

> 日期：2026-12-29  
> 分支：`fix/canon-approval-concurrency`  
> 审计基线：`bc68926a6110804e1509250ad2cbc8da94d6c9ae`  
> 当前代码提交：`e07323ae1ba9af34a7010d1a827d28dc5ca169b3`、`533cb7dbd728151c8bacd6bee092c1baff8f91ab`、`1ffb7b45206c8d7392e6a8b0ce99f2749427349d`  
> 状态：CODE_IMPLEMENTED / STATIC_AUDIT_COMPLETED / NOT VERIFIED

## 1. 审计范围

- `api/novel-context.ts`：事实读取、Canon 投影、人物知识/状态、世界规则和伏笔上下文组装。
- `api/chapter-router.ts`：章节合同生成、正文生成、Canon 提取三个章节级入口。
- `api/novel-router.ts`：完整建档、首批六章合同生成、设定生成、伏笔管理。
- `api/novel-context.test.ts`：章节时间边界、作者来源知识/伏笔投影用例。
- `db/schema.ts`：characters、world_rules、canon_facts、foreshadowings 的字段语义。

本报告只记录源码静态审计与代码修改，不代表运行验证或业务验收。

## 2. 人物知识与人物状态

### 已确认的正确边界

1. `contextText` 不再把 `characters.knowledge`、`characters.state` 这两个可变聚合字段注入模型；动态人物状态和知识以已批准 Canon 事实为权威来源。
2. 人物基础档案仅使用 confirmed 人物；作者 secret 单独放入“作者保密设定”区域，并明确标注不代表角色知情。
3. `character_state`、`knowledge` 事实通过 Canon change 的 `characterId` 关联具体人物。
4. `projectCanonFacts` 统一验证来源候选审批、来源归属、审批元数据、故事有效时间和 Retcon 链；作者来源知识/状态按 `validFrom` 过滤。
5. `generatePlan`、`generateDraft`、`extractCanon` 均以目标章节构建上下文，并调用 `contextText`，没有发现这三条主链路自行从原始 facts 重做审批过滤。

### 尚未闭环

- 当前人物知识事实会以角色 ID 作为归属信息进入编剧上下文，但尚未按当前章节 POV 人物做服务端可执行的知识白名单过滤。
- `chapters.pov` 是自由文本字段，不是稳定的 characterId 关系；不能安全地通过姓名字符串猜测 POV 身份。
- 因此“角色知识按角色归属”已有数据约束，“当前 POV 只能使用其已知信息”仍主要依赖提示词，需由 NOVEL-004 建立 POV 身份、获知时间、知道/未知/误解/怀疑等正式模型后再实现硬过滤。
- 人物状态事实目前作为统一 Canon 事实提供；后续应在 Context Pack 中提供更明确的状态分区和证据来源，但不得重新引入 characters.state 双写。

## 3. 世界规则

- `world_rules` 是静态基础规则档案，模型上下文只纳入 confirmed 规则，并排除 category 为“正史补充”的规则，避免把动态补充伪装成无时间边界的基础规则。
- 动态世界规则使用 `kind=world_rule` 的 Canon 事实，经过 `projectCanonFacts` 的 validFrom/validUntil 与 Retcon 链过滤。
- Canon 审批代码明确不把人物状态、人物知识和世界规则事实回写到无时间边界的聚合字段，避免未来设定覆盖早期章节。
- 本轮发现首批六章蓝图入口此前只传入 `context.rules`，没有单独传入作者维护的世界规则 Canon 时间线。现已增加“作者维护的世界规则时间线”输入，并保留其故事章节锚点。
- 尚需后续确认所有其他非章节级创作入口对未来时间线的使用策略；章节级入口必须继续使用目标章节投影。

## 4. 伏笔生命周期

当前存在两种来源，不能视为已经统一管理：

| 来源 | 存储 | 当前能力 | 缺口 |
|---|---|---|---|
| 传统伏笔 | `foreshadowings` | planted/developing/reinforced/ready/paid_off/abandoned 生命周期；可维护预期回收、实际回收章节和结果 | 仅按传统表管理 |
| 作者正史伏笔 | `canon_facts`，kind=foreshadowing | 经 Canon 审批、故事时间过滤和 Retcon；页面只读展示 | 没有传统伏笔状态、payoffChapterId、payoffCondition、payoffNote 等生命周期字段；不能在原页面更新进度 |

额外发现：

- 两种来源分别进入“已埋设且尚未回收的伏笔”和“作者维护的正史伏笔”提示词分区，尚无可靠的跨来源身份或去重关系。
- 不能按标题或描述文本自动去重；相同标题可能是不同伏笔，文本相似也不能证明同一实体。
- 传统伏笔查询按最近更新时间倒序并限制 120 条，随后才按目标章节过滤；大量活跃伏笔时，较早但仍有效的伏笔可能被新记录挤出上下文。
- 首批六章合同生成此前没有传入传统活动伏笔或作者 Canon 伏笔。本轮已把两类伏笔分别加入蓝图输入，但没有伪造作者 Canon 伏笔的传统生命周期状态。

结论：展示与上下文消费已部分合并，管理生命周期尚未统一。下一批需要先确定统一伏笔身份/来源/状态/回收契约，再决定兼容迁移；本轮不擅自把两张表合并或按文本去重。

## 5. 本轮发现并修复

### E7-01 — 首批六章蓝图遗漏作者 Canon 与伏笔数据

原 `completeFullProject` 只把人物、世界规则和事件传入模型：
- 作者维护的 character_state / knowledge / world_rule / foreshadowing 没有进入首批六章蓝图专用输入。
- 传统活动伏笔也没有进入该入口。
- 人物与规则直接读取原始集合，没有在该入口明确阻止 candidate 档案进入生成。
- 新生成成功返回的 eventCount 只统计传统 events，没有使用合并后的 eventTimeline。

修复：
- 首批蓝图生成前拒绝仍有 candidate 人物或世界规则的项目，要求先完成基础档案审批。
- 生成输入只使用 confirmed 人物和 confirmed 世界基础规则。
- 从 `context.canonProjection.facts` 读取已通过统一投影的作者来源人物状态、角色知识、世界规则和伏笔，并保留 `validFrom` 对应的 storyChapter。
- 同时传入传统活动伏笔 `context.foreshadowings`；两类伏笔仍明确分区，不假装已有统一生命周期。
- eventCount 改为统计合并后的 eventTimeline。

### E7-02 — 缺失目标章节时上下文可能退化为无时间边界

原 `contextText(context, chapterId)` 在找不到目标章节时将 target 设为 undefined，随后重新执行无目标章节的 Canon 投影。这样章节级调用若遇到上下文快照缺少目标章节，可能退化为全时间线输入。

修复：
- 只要调用方提供 chapterId，就必须在当前上下文快照中找到对应章节。
- 找不到时直接抛错并停止生成，不再回退到无目标章节上下文。
- 新增静态测试用例覆盖该 fail-closed 分支。

## 6. 提交记录

| Commit | 内容 |
|---|---|
| `8e2ce2684105c7f110b1cefe90dd8172a6ec7d7e` | 首批蓝图静态规则集合排除“正史补充”，与章节上下文分类保持一致 |
| `e07323ae1ba9af34a7010d1a827d28dc5ca169b3` | 首批六章蓝图使用 confirmed 档案、纳入作者 Canon 人物状态/知识/世界规则/伏笔及传统活动伏笔，修正事件计数 |
| `533cb7dbd728151c8bacd6bee092c1baff8f91ab` | 章节级上下文找不到目标章节时 fail-closed |
| `1ffb7b45206c8d7392e6a8b0ce99f2749427349d` | 增加缺失目标章节的上下文边界测试源码 |

## 7. 验证边界与剩余任务

- 已进行源码级静态审查和修改锚点核对。
- 未运行 Vitest、TypeScript、lint、build、CI、数据库迁移、真实模型调用或实际业务测试。
- 新增测试仅写入，未执行；本批状态为 NOT VERIFIED。
- NOVEL-004 仍需正式实现 POV 人物身份和知识可见性过滤。
- 伏笔仍需统一生命周期领域契约、跨来源身份和去重策略；不得以标题去重或直接删除历史表。
- 传统伏笔 120 条预取上限与上下文总长度预算仍需专项审计。
- 下一步建议完成伏笔生命周期统一方案，再审计 Canon 版本变化后派生数据、缓存和章节上下文快照的失效链路。
