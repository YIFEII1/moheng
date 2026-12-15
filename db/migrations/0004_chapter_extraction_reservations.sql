ALTER TABLE `chapters`
  ADD COLUMN `reservationRunId` bigint unsigned NULL,
  ADD COLUMN `reservationWorkerId` varchar(64) NULL,
  ADD COLUMN `reservedChapterVersion` int NULL,
  ADD COLUMN `reservationExpiresAt` timestamp NULL,
  ADD COLUMN `reservationPreviousStatus` enum('planned', 'draft') NULL,
  ADD KEY `chapter_reservation_run_idx` (`reservationRunId`, `reservationWorkerId`);