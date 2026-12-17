-- Enforce database-level idempotency for chapter numbering, chapter snapshots,
-- and approved canon facts. No historical rows are modified or deleted.
-- Duplicate preflight happens before any ALTER; a guard-key collision aborts safely.
CREATE TEMPORARY TABLE `_moheng_unique_preflight` (`guard` varchar(64) NOT NULL PRIMARY KEY);
--> statement-breakpoint
INSERT INTO `_moheng_unique_preflight` (`guard`) VALUES ('chapters_owner_novel_number'), ('chapter_versions_chapter_version'), ('canon_facts_change_id');
--> statement-breakpoint
SET @moheng_ddl = IF(EXISTS (SELECT 1 FROM `chapters` GROUP BY `userId`, `novelId`, `number` HAVING COUNT(*) > 1), 'INSERT INTO `_moheng_unique_preflight` VALUES (''chapters_owner_novel_number'')', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF(EXISTS (SELECT 1 FROM `chapter_versions` GROUP BY `chapterId`, `version` HAVING COUNT(*) > 1), 'INSERT INTO `_moheng_unique_preflight` VALUES (''chapter_versions_chapter_version'')', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF(EXISTS (SELECT 1 FROM `canon_facts` GROUP BY `changeId` HAVING COUNT(*) > 1), 'INSERT INTO `_moheng_unique_preflight` VALUES (''canon_facts_change_id'')', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
DROP TEMPORARY TABLE `_moheng_unique_preflight`;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapters' AND INDEX_NAME = 'chapter_owner_novel_number_unique') = 0, 'ALTER TABLE `chapters` ADD UNIQUE INDEX `chapter_owner_novel_number_unique` (`userId`, `novelId`, `number`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapter_versions' AND INDEX_NAME = 'chapter_version_unique') = 0, 'ALTER TABLE `chapter_versions` ADD UNIQUE INDEX `chapter_version_unique` (`chapterId`, `version`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'canon_facts' AND INDEX_NAME = 'fact_change_unique') = 0, 'ALTER TABLE `canon_facts` ADD UNIQUE INDEX `fact_change_unique` (`changeId`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
