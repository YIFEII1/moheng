CREATE TABLE `foreshadowings` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `novelId` bigint unsigned NOT NULL,
  `userId` bigint unsigned NOT NULL,
  `sourceChapterId` bigint unsigned NULL,
  `targetChapterNumber` int NULL,
  `payoffChapterId` bigint unsigned NULL,
  `title` varchar(200) NOT NULL,
  `description` text NOT NULL,
  `payoffCondition` text NOT NULL,
  `payoffNote` text NOT NULL,
  `status` enum('planted','developing','reinforced','ready','paid_off','abandoned') NOT NULL DEFAULT 'planted',
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `foreshadowing_novel_idx` (`novelId`),
  KEY `foreshadowing_source_idx` (`sourceChapterId`),
  KEY `foreshadowing_payoff_idx` (`payoffChapterId`)
);
