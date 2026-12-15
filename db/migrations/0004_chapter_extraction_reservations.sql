SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapters' AND COLUMN_NAME = 'reservationRunId') = 0, 'ALTER TABLE `chapters` ADD COLUMN `reservationRunId` bigint unsigned NULL', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapters' AND COLUMN_NAME = 'reservationWorkerId') = 0, 'ALTER TABLE `chapters` ADD COLUMN `reservationWorkerId` varchar(64) NULL', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapters' AND COLUMN_NAME = 'reservedChapterVersion') = 0, 'ALTER TABLE `chapters` ADD COLUMN `reservedChapterVersion` int NULL', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapters' AND COLUMN_NAME = 'reservationExpiresAt') = 0, 'ALTER TABLE `chapters` ADD COLUMN `reservationExpiresAt` timestamp NULL', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapters' AND COLUMN_NAME = 'reservationPreviousStatus') = 0, 'ALTER TABLE `chapters` ADD COLUMN `reservationPreviousStatus` enum(''planned'', ''draft'') NULL', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
--> statement-breakpoint
SET @moheng_ddl = IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chapters' AND INDEX_NAME = 'chapter_reservation_run_idx') = 0, 'ALTER TABLE `chapters` ADD KEY `chapter_reservation_run_idx` (`reservationRunId`, `reservationWorkerId`)', 'SELECT 1');
--> statement-breakpoint
PREPARE moheng_stmt FROM @moheng_ddl;
--> statement-breakpoint
EXECUTE moheng_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE moheng_stmt;
