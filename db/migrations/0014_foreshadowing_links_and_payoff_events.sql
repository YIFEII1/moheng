-- NOVEL-002E-8 E8-4A: additive storage for explicit cross-source links and Canon payoff history.
-- No historical rows are auto-linked or migrated. Retcon does not mutate payoff events.
CREATE TABLE `foreshadowing_links` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `novelId` bigint unsigned NOT NULL,
  `userId` bigint unsigned NOT NULL,
  `legacyForeshadowingId` bigint unsigned NOT NULL,
  `canonFactId` bigint unsigned NOT NULL,
  `canonFactKey` varchar(96) NOT NULL,
  `status` enum('active','revoked') NOT NULL DEFAULT 'active',
  `reason` text NOT NULL,
  `linkedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `linkedBy` bigint unsigned NOT NULL,
  `revokedAt` timestamp NULL,
  `revokedBy` bigint unsigned NULL,
  PRIMARY KEY (`id`),
  KEY `foreshadow_link_owner_novel_status_idx` (`userId`, `novelId`, `status`),
  KEY `foreshadow_link_legacy_idx` (`novelId`, `legacyForeshadowingId`, `status`),
  KEY `foreshadow_link_canon_key_idx` (`novelId`, `canonFactKey`, `status`),
  KEY `foreshadow_link_canon_fact_idx` (`canonFactId`)
);
--> statement-breakpoint
CREATE TABLE `canon_foreshadowing_events` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `novelId` bigint unsigned NOT NULL,
  `userId` bigint unsigned NOT NULL,
  `canonFactKey` varchar(96) NOT NULL,
  `canonFactId` bigint unsigned NOT NULL,
  `eventType` enum('payoff_recorded','payoff_retracted','abandoned') NOT NULL,
  `chapterId` bigint unsigned NULL,
  `chapterNumberSnapshot` int NULL,
  `note` text NOT NULL,
  `supersedesEventId` bigint unsigned NULL,
  `status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `createdBy` bigint unsigned NOT NULL,
  `reviewedAt` timestamp NULL,
  `reviewedBy` bigint unsigned NULL,
  PRIMARY KEY (`id`),
  KEY `canon_foreshadow_event_owner_key_idx` (`userId`, `novelId`, `canonFactKey`),
  KEY `canon_foreshadow_event_fact_idx` (`canonFactId`),
  KEY `canon_foreshadow_event_supersedes_idx` (`supersedesEventId`),
  KEY `canon_foreshadow_event_status_idx` (`novelId`, `status`)
);
--> statement-breakpoint
-- Referential, ownership, approval, logical-key, and active-link uniqueness checks
-- are mandatory in the transactional API before any row can be written or approved.
-- MySQL has no portable partial unique index for active-only rows; serialize link
-- creation/revocation on the owning novel row and check both active endpoints.
