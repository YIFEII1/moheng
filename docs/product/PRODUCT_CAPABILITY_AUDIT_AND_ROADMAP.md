# 墨衡产品能力审计索引

> 本文件已由 V2.0 产品实施计划取代。旧版任务设计包含通用 Agent 平台、多 Agent DAG、跨领域调度等不符合当前产品边界的规划，已从本文件移除。

## 当前有效文档

1. **唯一有效实施计划**：[NOVEL_IMPLEMENTATION_PLAN.md](NOVEL_IMPLEMENTATION_PLAN.md)
   - 定义产品边界、任务优先级、依赖关系、验收标准和执行状态。
   - 所有新任务和任务状态只在该文件维护，避免多份计划冲突。
2. **小说领域源码审计**：[NOVEL_DOMAIN_MODEL_AUDIT.md](NOVEL_DOMAIN_MODEL_AUDIT.md)
   - 记录当前 Schema、API、上下文和页面的源码事实与能力缺口。
   - 属于审计基线，不再作为独立任务排期。
3. **NOVEL-001 人物状态契约**：[NOVEL_001_CHARACTER_STATE_CONTRACT.md](NOVEL_001_CHARACTER_STATE_CONTRACT.md)
   - 当前正在执行的人物稳定档案、作者备注、正式动态状态和角色认知边界。
4. **工程执行台账**：[OPTIMIZATION_PLAN_AND_PROGRESS.md](../engineering/OPTIMIZATION_PLAN_AND_PROGRESS.md)
   - 记录每次实现、验证、提交、CI 和剩余风险。
   - 历史任务保留为审计记录；当前产品功能任务以 NOVEL_IMPLEMENTATION_PLAN.md 为准。

## 产品定位

墨衡是 AI 小说创作工作台，服务于从创意、故事规划、设定管理、章节创作、文学审校到作品交付的完整流程。

小说策划、世界观设计、人物设计、编剧、编辑、剧情审校、设定审校和视觉设计是小说生产中的专业职责，不构成通用 Agent 平台目标。

## 审计边界

- 只在 `fix/canon-approval-concurrency` 分支推进。
- 保留必要的底层任务状态、执行、取消、恢复、日志、错误处理和并发控制。
- 不建设通用 DAG 平台、跨领域 Agent 调度、Agent 资源配额或工作流模板市场。
- 不将静态源码审计或 CI 通过误报为业务验收通过。
- 暂不执行真实业务端到端测试、真实模型调用或生产数据操作，除非用户另行明确要求。
