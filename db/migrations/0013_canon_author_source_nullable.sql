-- NOVEL-002E-1: allow explicit author-origin Canon records without fake chapter IDs.
-- Refuse migration when existing records cannot be represented by the source-branch contract.
CREATE TEMPORARY TABLE `_moheng_canon_author_source_preflight` (`guard` varchar(64) NOT NULL PRIMARY KEY);
--> statement-breakpoint
INSERT INTO `_moheng_canon_author_source_preflight` (`guard`) VALUES ('invalid_canon_change_source'), ('invalid_canon_fact_source');
--> statement-breakpoint
SET @moheng_ddl = IF(EXISTS (
  SELECT 1 FROM `canon_changes` AS cc
  LEFT JOIN `chapters` AS c ON c.`id` = cc.`chapterId` AND c.`novelId` = cc.`novelId` AND c.`userId` = cc.`userId`
  LEFT JOIN `novels` AS n ON n.`id` = cc.`novelId` AND n.`userId` = cc.`userId`
  WHERE n.`id` IS NULL OR cc.`sourceType` IS NULL
     OR (cc.`sourceType` IN ('chapter_extraction', 'migration') AND (cc.`chapterId` IS NULL OR c.`id` IS NULL OR cc.`baseVersion` IS NULL))
     OR (cc.`sourceType` IN ('author_entry', 'author_revision') AND (cc.`chapterId` IS NOT NULL OR cc.`baseVersion` IS NOT NULL))
), 'INSERT INTO `_moheng_canon_author_source_preflight` VALUES (''invalid_canon_change_source'')', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF(EXISTS (
  SELECT 1 FROM `canon_facts` AS cf
  LEFT JOIN `chapters` AS c ON c.`id` = cf.`chapterId` AND c.`novelId` = cf.`novelId` AND c.`userId` = cf.`userId`
  LEFT JOIN `novels` AS n ON n.`id` = cf.`novelId` AND n.`userId` = cf.`userId`
  LEFT JOIN `canon_changes` AS cc ON cc.`id` = cf.`changeId`
    AND cc.`novelId` = cf.`novelId` AND cc.`userId` = cf.`userId`
    AND cc.`chapterId` <=> cf.`chapterId` AND cc.`sourceType` = cf.`sourceType`
  WHERE n.`id` IS NULL OR cc.`id` IS NULL OR cf.`sourceType` IS NULL
     OR (cf.`sourceType` IN ('chapter_extraction', 'migration') AND (cf.`chapterId` IS NULL OR c.`id` IS NULL))
     OR (cf.`sourceType` IN ('author_entry', 'author_revision') AND cf.`chapterId` IS NOT NULL)
), 'INSERT INTO `_moheng_canon_author_source_preflight` VALUES (''invalid_canon_fact_source'')', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
DROP TEMPORARY TABLE `_moheng_canon_author_source_preflight`;
--> statement-breakpoint
-- Preserve all historical rows; application-level source validation follows in NOVEL-002E-2.
ALTER TABLE `canon_changes`
  MODIFY COLUMN `chapterId` bigint unsigned NULL,
  MODIFY COLUMN `baseVersion` int NULL;
--> statement-breakpoint
ALTER TABLE `canon_facts`
  MODIFY COLUMN `chapterId` bigint unsigned NULL;
