# DB-001 数据完整性审计（第一轮源码审计）

> 仓库：`YIFEII1/moheng`  
> 分支：`fix/canon-approval-concurrency`  
> 审计基线：`13493d21b0d955284f97cfb40550b0d3df0d29fe`  
> 日期：2026-12-18  
> 范围：schema、迁移 0000–0010、研究/小说/章节/视觉/系统路由及共享所有权 helper。  
> 证据边界：这是源码结构审计，不代表已经检查生产数据库中的实际行数据。

## 1. 执行结论

第一轮确认：当前数据模型在应用层显式维护了不少所有权校验和事务，但数据库层没有外键，无法独立阻止孤儿行、跨用户父子错配或被绕过应用层的写入。下一步不能直接批量添加外键；应先在目标 MySQL 环境运行本文件中的只读诊断，确认数据现状，再分批增加约束。

本轮不改 schema、不清理历史数据，也不声称数据库中已经存在孤儿记录。源码缺少约束是已确认事实；实际数据异常数量仍未知。

## 2. 关系矩阵

| 子表 | 关联字段 | 预期父表 | 所有权/业务不变量 | 当前数据库约束 |
|---|---|---|---|---|
| research_sources | researchId, userId | research_projects, users | source.userId = project.userId | 无 FK |
| research_findings | researchId, sourceId, workflowRunId, userId | research_projects, research_sources, workflow_runs, users | 三个父对象必须归属同一用户；source 必须属于 research | 无 FK |
| learning_briefs | researchId, workflowRunId, userId | research_projects, workflow_runs, users | brief 与 research/run 同属一用户 | 无 FK |
| novels | researchId?, learningBriefId?, userId | research_projects, learning_briefs, users | 引用的 research/brief 必须属于小说所有者；brief 与 research 应匹配 | 无 FK |
| characters / world_rules | novelId, workflowRunId?, userId | novels, workflow_runs, users | 父小说与 run 必须同属 user | 无 FK |
| chapters | novelId, reservationRunId?, userId | novels, workflow_runs, users | novel 与 run 必须同属 user；章节号在小说内唯一 | 无 FK；唯一键含 userId |
| chapter_versions | chapterId, workflowRunId?, userId | chapters, workflow_runs, users | chapter 与 run 必须同属 user；版本号在 chapter 内唯一 | 无 FK |
| draft_candidates | chapterId, workflowRunId?, userId | chapters, workflow_runs, users | chapter 与 run 必须同属 user；baseVersion 应对应有效章节版本 | 无 FK |
| canon_changes | novelId, chapterId, characterId?, workflowRunId?, userId | novels, chapters, characters, workflow_runs, users | chapter/character/run 均属于 novel 和 user | 无 FK |
| canon_facts | novelId, chapterId, changeId, userId | novels, chapters, canon_changes, users | 三个父对象属于同一小说/用户；一条 change 至多生成一条 fact | changeId 有唯一索引，其余无 FK |
| foreshadowings | novelId, sourceChapterId?, payoffChapterId?, userId | novels, chapters, users | 可选章节均属于该 novel/user | 无 FK |
| plot_events | novelId, chapterId?, workflowRunId?, userId | novels, chapters, workflow_runs, users | 可选 chapter/run 属于该 novel/user | 无 FK |
| visual_assets | novelId, chapterId?, characterId?, userId | novels, chapters, characters, users | 可选 chapter/character 属于该 novel/user | 无 FK |
| workflow_runs | researchId?, novelId?, userId | research_projects, novels, users | research/novel 必须属于 run.userId；两者同时存在时业务关系需一致 | 无 FK |
| stored_files | ownerId | users | owner 必须存在；对象存储 key 与元数据生命周期一致 | 无 FK |

此外，`chapters.reservationRunId` 是资源预留关系；与普通产物 workflowRunId 不同，需在释放/恢复事务中验证 run、worker、fencing token 和租约，不应只依赖普通 FK。

## 3. 已确认问题与风险

### DBI-001：数据库完全缺少外键
初始迁移 `0000_melodic_luke_cage.sql` 只创建表、唯一约束和普通索引，没有定义 `FOREIGN KEY`。后续 0001–0010 也没有补充外键。

影响：
- 绕过 tRPC/router 的写入可产生不存在的父 ID；
- 删除父记录时数据库不会阻止或清理子记录；
- 仅依赖应用层查询无法覆盖未来新增写入入口、脚本和后台任务。

决策：先做数据盘点；优先补充所有权复合约束，不能简单给所有 bigint ID 加单列 FK。

### DBI-002：章节唯一键的所有权维度不合理
当前 schema 和 0010 迁移创建唯一索引：
`(userId, novelId, number)`。

业务语义是一个小说中的章节号唯一。小说 ID 已是全局主键，因此合理的最终不变量应是 `(novelId, number)` 唯一。当前索引把 userId 纳入唯一性，可能掩盖 novelId 与 userId 错配记录，导致同一本小说在异常 owner 下出现重复章节号。

处理顺序：
1. 执行跨用户归属诊断；
2. 执行按 `novelId, number` 的重复诊断；
3. 对异常记录做人工确认/隔离，不自动改 owner 或删除；
4. 再以 fail-closed 迁移将唯一键收敛到 `(novelId, number)`。

### DBI-003：冗余章节索引
schema 同时声明 `chapter_owner_novel_number_idx` 和 `chapter_owner_novel_number_unique`，两者列顺序相同。唯一索引通常已覆盖相同前缀查询，普通索引是冗余候选。需结合慢查询/EXPLAIN 验证后移除，避免无意义写放大。

### DBI-004：父子 userId 一致性没有数据库保证
多张子表重复保存 userId 和 parentId。应用层部分路径已使用 ownNovel/ownChapter/ownResearch 或在查询中同时过滤 userId，但 schema 本身不保证父子 owner 一致。

推荐模式：
- 父表增加/确认 `UNIQUE(id, userId)`；
- 子表建立 `FOREIGN KEY(parentId, userId) REFERENCES parent(id, userId)`；
- 对多个父对象的行分别建立复合外键；
- 只有业务语义允许为空时才使用 nullable 复合外键；
- workflow_runs 的 researchId/novelId 等关系要额外校验语义，不可只靠 FK 解决。

MySQL 要求被引用列具有合适索引，复合 FK 的列顺序和类型必须匹配。参见 MySQL 官方约束说明： https://dev.mysql.com/doc/refman/8.4/en/create-table-foreign-keys.html

### DBI-005：研究来源链完整性
research_findings 同时引用 researchId 和 sourceId，但目前没有数据库约束保证 sourceId 属于同一 research，也没有保证 source.userId = finding.userId。单独对 sourceId 和 researchId 加单列 FK 仍不足以保证该业务不变量。

建议以 `(sourceId, researchId, userId)` 复合关系建模，或通过事务写入校验并建立数据库可表达的复合唯一键/外键。

### DBI-006：Canon 三方归属一致性
canon_facts 同时包含 novelId、chapterId、changeId、userId。当前仅 changeId 唯一；无法保证 fact 的 chapter/change 均属于 novel 和同一 user。canon_changes 也无法由数据库保证 chapter/character 与 novel 的归属一致。

此类关系影响正史可信度，优先级高于一般素材关联。应在 CANON 写入事务中持续校验，并在历史数据清查后增加复合约束。

### DBI-007：文件元数据与对象存储不是原子事务
visual-router 上传流程先调用对象存储，再插入 stored_files，最后更新 visual_assets.fileKey。三个系统操作不具备一个数据库事务原子性；中途失败可能遗留对象或元数据不一致。研究文件上传也存在对象存储与数据库分步写入。

建议采用明确的补偿策略：失败删除已上传对象；清理失败进入可重试 orphan-cleanup 队列；定期扫描对象存储 key 与 stored_files/业务引用差异。不能仅增加 FK 解决。

## 4. 只读诊断 SQL

以下 SQL 只读，不更新、不删除数据。建议先在脱敏的生产快照或 staging 执行，记录每个查询的异常数量和样例 ID。

### 4.1 章节归属和唯一性

```sql
-- 子表 userId 与小说 owner 不一致
SELECT c.id, c.novelId, c.userId AS childUserId, n.userId AS novelUserId
FROM chapters c JOIN novels n ON n.id = c.novelId
WHERE c.userId <> n.userId;

-- 章节号按真实业务键重复（不包含 userId）
SELECT novelId, number, COUNT(*) AS rowCount
FROM chapters GROUP BY novelId, number HAVING COUNT(*) > 1;

-- 父小说不存在
SELECT c.id, c.novelId FROM chapters c
LEFT JOIN novels n ON n.id = c.novelId WHERE n.id IS NULL;
```

### 4.2 章节版本与候选

```sql
SELECT v.id, v.chapterId, v.userId, c.userId AS chapterUserId
FROM chapter_versions v JOIN chapters c ON c.id = v.chapterId
WHERE v.userId <> c.userId;

SELECT d.id, d.chapterId, d.userId, c.userId AS chapterUserId
FROM draft_candidates d JOIN chapters c ON c.id = d.chapterId
WHERE d.userId <> c.userId;

SELECT chapterId, version, COUNT(*) AS rowCount
FROM chapter_versions GROUP BY chapterId, version HAVING COUNT(*) > 1;
```

### 4.3 研究数据链

```sql
SELECT s.id, s.researchId, s.userId, p.userId AS projectUserId
FROM research_sources s LEFT JOIN research_projects p ON p.id = s.researchId
WHERE p.id IS NULL OR s.userId <> p.userId;

SELECT f.id, f.researchId, f.sourceId, f.userId,
       p.userId AS projectUserId, s.researchId AS sourceResearchId, s.userId AS sourceUserId
FROM research_findings f
LEFT JOIN research_projects p ON p.id = f.researchId
LEFT JOIN research_sources s ON s.id = f.sourceId
WHERE p.id IS NULL OR s.id IS NULL
   OR f.userId <> p.userId OR f.userId <> s.userId
   OR f.researchId <> s.researchId;

SELECT b.id, b.researchId, b.userId, p.userId AS projectUserId
FROM learning_briefs b LEFT JOIN research_projects p ON p.id = b.researchId
WHERE p.id IS NULL OR b.userId <> p.userId;
```

### 4.4 小说与研究来源

```sql
SELECT n.id, n.userId, n.researchId, r.userId AS researchUserId
FROM novels n LEFT JOIN research_projects r ON r.id = n.researchId
WHERE n.researchId IS NOT NULL
  AND (r.id IS NULL OR n.userId <> r.userId);

SELECT n.id, n.userId, n.learningBriefId, b.userId AS briefUserId,
       n.researchId, b.researchId AS briefResearchId
FROM novels n LEFT JOIN learning_briefs b ON b.id = n.learningBriefId
WHERE n.learningBriefId IS NOT NULL
  AND (b.id IS NULL OR n.userId <> b.userId
       OR (n.researchId IS NOT NULL AND n.researchId <> b.researchId));
```

### 4.5 Canon、伏笔、事件、视觉资源

```sql
SELECT cc.id, cc.novelId, cc.chapterId, cc.userId,
       n.userId AS novelUserId, c.novelId AS chapterNovelId, c.userId AS chapterUserId
FROM canon_changes cc
LEFT JOIN novels n ON n.id = cc.novelId
LEFT JOIN chapters c ON c.id = cc.chapterId
WHERE n.id IS NULL OR c.id IS NULL
   OR cc.userId <> n.userId OR cc.userId <> c.userId
   OR cc.novelId <> c.novelId;

SELECT cf.id, cf.novelId, cf.chapterId, cf.changeId, cf.userId,
       cc.novelId AS changeNovelId, cc.chapterId AS changeChapterId, cc.userId AS changeUserId
FROM canon_facts cf
LEFT JOIN canon_changes cc ON cc.id = cf.changeId
LEFT JOIN chapters c ON c.id = cf.chapterId
WHERE cc.id IS NULL OR c.id IS NULL
   OR cf.novelId <> cc.novelId OR cf.chapterId <> cc.chapterId
   OR cf.userId <> cc.userId OR cf.userId <> c.userId;

SELECT f.id, f.novelId, f.userId, n.userId AS novelUserId
FROM foreshadowings f LEFT JOIN novels n ON n.id = f.novelId
WHERE n.id IS NULL OR f.userId <> n.userId;

SELECT e.id, e.novelId, e.chapterId, e.userId, n.userId AS novelUserId,
       c.novelId AS chapterNovelId, c.userId AS chapterUserId
FROM plot_events e
LEFT JOIN novels n ON n.id = e.novelId
LEFT JOIN chapters c ON c.id = e.chapterId
WHERE n.id IS NULL OR e.userId <> n.userId
   OR (e.chapterId IS NOT NULL AND
      (c.id IS NULL OR c.novelId <> e.novelId OR c.userId <> e.userId));

SELECT v.id, v.novelId, v.chapterId, v.characterId, v.userId,
       n.userId AS novelUserId, c.novelId AS chapterNovelId, ch.novelId AS characterNovelId
FROM visual_assets v
LEFT JOIN novels n ON n.id = v.novelId
LEFT JOIN chapters c ON c.id = v.chapterId
LEFT JOIN characters ch ON ch.id = v.characterId
WHERE n.id IS NULL OR v.userId <> n.userId
   OR (v.chapterId IS NOT NULL AND
      (c.id IS NULL OR c.novelId <> v.novelId OR c.userId <> v.userId))
   OR (v.characterId IS NOT NULL AND
      (ch.id IS NULL OR ch.novelId <> v.novelId OR ch.userId <> v.userId));
```

### 4.6 Workflow 和文件

```sql
SELECT w.id, w.userId, w.researchId, w.novelId,
       r.userId AS researchUserId, n.userId AS novelUserId
FROM workflow_runs w
LEFT JOIN research_projects r ON r.id = w.researchId
LEFT JOIN novels n ON n.id = w.novelId
WHERE (w.researchId IS NOT NULL AND (r.id IS NULL OR r.userId <> w.userId))
   OR (w.novelId IS NOT NULL AND (n.id IS NULL OR n.userId <> w.userId));

SELECT f.id, f.ownerId FROM stored_files f
LEFT JOIN users u ON u.id = f.ownerId WHERE u.id IS NULL;
```

注意：还需针对 characters/world_rules/chapters/canon_facts/visual_assets/research_findings 等表的 workflowRunId 做相同 owner + 资源域校验；不能只确认 workflow_runs.id 存在。

## 5. 迁移实施顺序

1. **只读盘点**：执行上述 SQL，导出异常行 ID、计数、抽样；生产数据只读。
2. **业务确认**：对每类异常确认是历史遗留、错误写入还是合法例外；不自动改 owner、不自动删除。
3. **修复/隔离**：生成可审计修复脚本；每条变更保留原值、理由、执行人和回滚材料。
4. **父键准备**：为需要复合外键的父表建立 `UNIQUE(id, userId)` 等候选键；确认 MySQL 版本、引擎、字段类型和索引。
5. **分批约束**：先低风险直属关系，再研究链、章节链、Canon 链，最后 workflow 和文件元数据；每批迁移前 fail-closed 预检。
6. **应用层保持校验**：数据库约束是最后防线，不替代授权和业务错误处理。
7. **验证**：空库迁移、带历史数据升级、重复迁移/部署恢复、约束拒绝非法写入、正常业务事务回归。

禁止：
- 未经确认执行 `ON DELETE CASCADE`；
- 直接删除孤儿数据；
- 将跨用户错配行静默改写为当前用户；
- 在迁移中关闭 `foreign_key_checks` 来绕过脏数据；
- 仅因测试空库迁移成功就宣称历史数据安全。

## 6. 下一轮实施项

| 子任务 | 优先级 | 目标 | 当前状态 |
|---|---|---|---|
| DBI-001 | P0 | 在 staging/生产快照执行只读诊断并固化结果 | BLOCKED：缺少数据库连接 |
| DBI-002 | P0 | 修正章节唯一业务键并清除重复索引 | 等待 DBI-001 |
| DBI-003 | P0 | 研究来源/结论/简报复合归属约束 | 等待数据诊断 |
| DBI-004 | P0 | 章节/版本/候选复合归属约束 | 等待数据诊断 |
| DBI-005 | P0 | Canon 变更/事实复合归属约束 | 等待数据诊断 |
| DBI-006 | P1 | 小说子资源、伏笔、事件、视觉资源约束 | 等待数据诊断 |
| DBI-007 | P1 | workflow run 与所有产物关联一致性 | 等待数据诊断 |
| DBI-008 | P1 | 对象存储孤儿资源补偿与扫描 | 后续实现 |

## 7. 审计限制

- 未访问生产数据库或真实用户数据。
- 未执行上述 SQL。
- 未检查对象存储 bucket 的实际对象清单。
- 未对所有后台脚本和部署外部写入方做运行时追踪。
- 本报告结论仅覆盖列出的源码与迁移；后续需要结合运行时数据和集成测试补齐证据。
