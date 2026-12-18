-- Fail closed before altering the schema if legacy Canon rows do not have
-- a valid chapter in the same novel; do not silently leave facts unbackfilled.
CREATE TEMPORARY TABLE `_moheng_canon_preflight` (`guard` varchar(64) NOT NULL PRIMARY KEY);
--> statement-breakpoint
INSERT INTO `_moheng_canon_preflight` (`guard`) VALUES ('orphan_canon_change'), ('orphan_canon_fact');
--> statement-breakpoint
SET @moheng_ddl = IF(EXISTS (
  SELECT 1 FROM `canon_changes` AS cc
  LEFT JOIN `chapters` AS c ON c.`id` = cc.`chapterId` AND c.`novelId` = cc.`novelId` AND c.`userId` = cc.`userId`
  LEFT JOIN `novels` AS n ON n.`id` = cc.`novelId` AND n.`userId` = cc.`userId`
  WHERE c.`id` IS NULL OR n.`id` IS NULL
), 'INSERT INTO `_moheng_canon_preflight` VALUES (''orphan_canon_change'')', 'SELECT 1');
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
  LEFT JOIN `canon_changes` AS cc ON cc.`id` = cf.`changeId` AND cc.`novelId` = cf.`novelId` AND cc.`chapterId` = cf.`chapterId` AND cc.`userId` = cf.`userId`
  WHERE c.`id` IS NULL OR n.`id` IS NULL OR cc.`id` IS NULL
), 'INSERT INTO `_moheng_canon_preflight` VALUES (''orphan_canon_fact'')', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
DROP TEMPORARY TABLE `_moheng_canon_preflight`;
--> statement-breakpoint
-- NOVEL-002B: additive Canon lifecycle metadata and deterministic legacy backfill.
-- Existing chapter/change ownership columns remain required and unchanged.
ALTER TABLE `novels`
  ADD COLUMN `canonVersion` int NOT NULL DEFAULT 1;

--> statement-breakpoint
ALTER TABLE `canon_changes`
  ADD COLUMN `sourceType` enum('chapter_extraction','author_entry','author_revision','migration') NULL,
  ADD COLUMN `baseCanonVersion` int NULL,
  ADD COLUMN `validFrom` int NULL,
  ADD COLUMN `targetFactId` bigint unsigned NULL,
  ADD COLUMN `revisionReason` text NULL;

--> statement-breakpoint
ALTER TABLE `canon_facts`
  ADD COLUMN `factKey` varchar(96) NULL,
  ADD COLUMN `revision` int NULL,
  ADD COLUMN `sourceType` enum('chapter_extraction','author_entry','author_revision','migration') NULL,
  ADD COLUMN `validFrom` int NULL,
  ADD COLUMN `validUntil` int NULL,
  ADD COLUMN `sourceAnchor` varchar(255) NULL,
  ADD COLUMN `supersedesFactId` bigint unsigned NULL,
  ADD COLUMN `revisionReason` text NULL,
  ADD COLUMN `recordedAt` timestamp NULL,
  ADD COLUMN `approvedAt` timestamp NULL,
  ADD COLUMN `approvedBy` bigint unsigned NULL;

--> statement-breakpoint
-- Historical candidates retain their real chapter source. The novel version is
-- initialized to 1; candidates are stamped against that baseline for the
-- compatibility period before NOVEL-002C activates optimistic concurrency.
UPDATE `canon_changes` AS cc
INNER JOIN `novels` AS n ON n.`id` = cc.`novelId`
SET cc.`sourceType` = 'chapter_extraction',
    cc.`baseCanonVersion` = n.`canonVersion`,
    cc.`validFrom` = (
      SELECT c.`number` FROM `chapters` AS c
      WHERE c.`id` = cc.`chapterId` AND c.`novelId` = cc.`novelId`
      LIMIT 1
    )
WHERE cc.`sourceType` IS NULL;

--> statement-breakpoint
-- Each legacy fact receives its own logical identity. Do not merge records by
-- title/content: identical text is not proof of identical domain identity.
-- validFrom is only a chapter-order compatibility anchor, not story-clock time.
UPDATE `canon_facts` AS cf
INNER JOIN `chapters` AS c
  ON c.`id` = cf.`chapterId` AND c.`novelId` = cf.`novelId`
LEFT JOIN `canon_changes` AS cc
  ON cc.`id` = cf.`changeId` AND cc.`novelId` = cf.`novelId`
SET cf.`factKey` = CONCAT('legacy:', cf.`id`),
    cf.`revision` = 1,
    cf.`sourceType` = 'chapter_extraction',
    cf.`validFrom` = c.`number`,
    cf.`sourceAnchor` = CONCAT('migration:chapter:', cf.`chapterId`),
    cf.`recordedAt` = cf.`createdAt`,
    cf.`approvedAt` = cc.`reviewedAt`,
    cf.`approvedBy` = CASE WHEN cc.`reviewedAt` IS NULL THEN NULL ELSE cf.`userId` END
WHERE cf.`factKey` IS NULL;

--> statement-breakpoint
CREATE UNIQUE INDEX `fact_revision_unique`
  ON `canon_facts` (`novelId`, `factKey`, `revision`);

--> statement-breakpoint
CREATE INDEX `fact_supersedes_idx`
  ON `canon_facts` (`supersedesFactId`);
