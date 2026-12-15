ALTER TABLE `chapter_versions`
  ADD COLUMN `title` varchar(200) NULL AFTER `version`,
  ADD COLUMN `summary` text NULL AFTER `title`,
  ADD COLUMN `pov` varchar(120) NULL AFTER `content`,
  ADD COLUMN `hook` text NULL AFTER `pov`,
  ADD COLUMN `wordTarget` int NULL AFTER `hook`,
  ADD COLUMN `chapterStatus` varchar(20) NULL AFTER `wordTarget`;
--> statement-breakpoint
-- Existing historical rows never stored the missing contract fields. Backfill only
-- the current version, whose values can be recovered from the live chapter row.
UPDATE `chapter_versions` v
INNER JOIN `chapters` c
  ON c.`id` = v.`chapterId`
 AND c.`userId` = v.`userId`
 AND c.`version` = v.`version`
SET
  v.`title` = c.`title`,
  v.`summary` = c.`summary`,
  v.`pov` = c.`pov`,
  v.`hook` = c.`hook`,
  v.`wordTarget` = c.`wordTarget`,
  v.`chapterStatus` = c.`status`;
