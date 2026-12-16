-- Associate generated chapter plans and draft candidates with their exact source workflows.
-- Legacy rows remain NULL; do not infer ownership from titles or timestamps.
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapter_versions' AND COLUMN_NAME = 'workflowRunId') = 0, 'ALTER TABLE `chapter_versions` ADD COLUMN `workflowRunId` BIGINT UNSIGNED NULL', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapter_versions' AND INDEX_NAME = 'version_workflow_run_idx') = 0, 'ALTER TABLE `chapter_versions` ADD INDEX `version_workflow_run_idx` (`workflowRunId`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'draft_candidates' AND COLUMN_NAME = 'workflowRunId') = 0, 'ALTER TABLE `draft_candidates` ADD COLUMN `workflowRunId` BIGINT UNSIGNED NULL', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'draft_candidates' AND INDEX_NAME = 'draft_workflow_run_idx') = 0, 'ALTER TABLE `draft_candidates` ADD INDEX `draft_workflow_run_idx` (`workflowRunId`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
