-- Chapter numbers are scoped to a novel, not to a (user, novel) pair.
-- Fail closed when historical rows violate the business key. No rows are rewritten.
CREATE TEMPORARY TABLE `_moheng_chapter_number_preflight` (`guard` varchar(64) NOT NULL PRIMARY KEY);
--> statement-breakpoint
INSERT INTO `_moheng_chapter_number_preflight` (`guard`) VALUES ('novel_number_duplicate');
--> statement-breakpoint
SET @moheng_ddl = IF(EXISTS (SELECT 1 FROM `chapters` GROUP BY `novelId`, `number` HAVING COUNT(*) > 1), 'INSERT INTO `_moheng_chapter_number_preflight` VALUES (''novel_number_duplicate'')', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
DROP TEMPORARY TABLE `_moheng_chapter_number_preflight`;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapters' AND INDEX_NAME = 'chapter_novel_number_unique') = 0, 'ALTER TABLE `chapters` ADD UNIQUE INDEX `chapter_novel_number_unique` (`novelId`, `number`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapters' AND INDEX_NAME = 'chapter_owner_novel_number_unique') > 0, 'ALTER TABLE `chapters` DROP INDEX `chapter_owner_novel_number_unique`', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapters' AND INDEX_NAME = 'chapter_owner_novel_number_idx') > 0, 'ALTER TABLE `chapters` DROP INDEX `chapter_owner_novel_number_idx`', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapters' AND INDEX_NAME = 'chapter_novel_idx') > 0, 'ALTER TABLE `chapters` DROP INDEX `chapter_novel_idx`', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
