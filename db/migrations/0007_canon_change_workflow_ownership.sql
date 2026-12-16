-- Associate each Canon change with the exact extraction workflow that produced it.
-- Existing rows remain NULL because their originating run cannot be inferred safely.
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'canon_changes' AND COLUMN_NAME = 'workflowRunId') = 0, 'ALTER TABLE `canon_changes` ADD COLUMN `workflowRunId` BIGINT UNSIGNED NULL', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'canon_changes' AND INDEX_NAME = 'change_workflow_run_idx') = 0, 'ALTER TABLE `canon_changes` ADD INDEX `change_workflow_run_idx` (`workflowRunId`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
