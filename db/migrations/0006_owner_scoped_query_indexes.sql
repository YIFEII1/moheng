-- Composite indexes for owner-scoped project detail and timeline queries.
-- Additive and idempotent: existing rows are preserved; no uniqueness assumptions are made.
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'research_sources' AND INDEX_NAME = 'source_owner_research_id_idx') = 0, 'ALTER TABLE `research_sources` ADD INDEX `source_owner_research_id_idx` (`userId`, `researchId`, `id`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'research_findings' AND INDEX_NAME = 'finding_owner_research_created_idx') = 0, 'ALTER TABLE `research_findings` ADD INDEX `finding_owner_research_created_idx` (`userId`, `researchId`, `createdAt`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'learning_briefs' AND INDEX_NAME = 'brief_owner_research_created_idx') = 0, 'ALTER TABLE `learning_briefs` ADD INDEX `brief_owner_research_created_idx` (`userId`, `researchId`, `createdAt`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapters' AND INDEX_NAME = 'chapter_owner_novel_number_idx') = 0, 'ALTER TABLE `chapters` ADD INDEX `chapter_owner_novel_number_idx` (`userId`, `novelId`, `number`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapter_versions' AND INDEX_NAME = 'version_owner_chapter_created_idx') = 0, 'ALTER TABLE `chapter_versions` ADD INDEX `version_owner_chapter_created_idx` (`userId`, `chapterId`, `createdAt`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'draft_candidates' AND INDEX_NAME = 'draft_owner_chapter_created_idx') = 0, 'ALTER TABLE `draft_candidates` ADD INDEX `draft_owner_chapter_created_idx` (`userId`, `chapterId`, `createdAt`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'canon_changes' AND INDEX_NAME = 'change_owner_novel_created_idx') = 0, 'ALTER TABLE `canon_changes` ADD INDEX `change_owner_novel_created_idx` (`userId`, `novelId`, `createdAt`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'canon_changes' AND INDEX_NAME = 'change_owner_status_created_idx') = 0, 'ALTER TABLE `canon_changes` ADD INDEX `change_owner_status_created_idx` (`userId`, `status`, `createdAt`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'canon_facts' AND INDEX_NAME = 'fact_owner_novel_created_idx') = 0, 'ALTER TABLE `canon_facts` ADD INDEX `fact_owner_novel_created_idx` (`userId`, `novelId`, `createdAt`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'foreshadowings' AND INDEX_NAME = 'foreshadow_owner_novel_created_idx') = 0, 'ALTER TABLE `foreshadowings` ADD INDEX `foreshadow_owner_novel_created_idx` (`userId`, `novelId`, `createdAt`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'plot_events' AND INDEX_NAME = 'event_owner_novel_id_idx') = 0, 'ALTER TABLE `plot_events` ADD INDEX `event_owner_novel_id_idx` (`userId`, `novelId`, `id`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'visual_assets' AND INDEX_NAME = 'visual_owner_novel_updated_idx') = 0, 'ALTER TABLE `visual_assets` ADD INDEX `visual_owner_novel_updated_idx` (`userId`, `novelId`, `updatedAt`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'workflow_runs' AND INDEX_NAME = 'run_owner_created_idx') = 0, 'ALTER TABLE `workflow_runs` ADD INDEX `run_owner_created_idx` (`userId`, `createdAt`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
