CREATE TABLE `anime_projects` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `userId` bigint unsigned NOT NULL,
  `title` varchar(180) NOT NULL,
  `description` text NOT NULL,
  `aspectRatio` varchar(16) NOT NULL DEFAULT '16:9',
  `frameRate` int NOT NULL DEFAULT 24,
  `language` varchar(32) NOT NULL DEFAULT 'zh-CN',
  `targetDurationSeconds` int NOT NULL DEFAULT 60,
  `visualStyle` longtext NOT NULL,
  `status` enum('draft','sources_imported','sources_analyzed','bible_review','script_review','storyboard_review','asset_preparation','shot_package_review','exported','archived') NOT NULL DEFAULT 'draft',
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `anime_project_owner_created_idx` (`userId`, `createdAt`)
);
--> statement-breakpoint

CREATE TABLE `anime_sources` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `projectId` bigint unsigned NOT NULL,
  `userId` bigint unsigned NOT NULL,
  `kind` enum('comic_image','comic_pdf','comic_archive','video') NOT NULL,
  `name` varchar(255) NOT NULL,
  `fileKey` varchar(768) NOT NULL,
  `contentType` varchar(160) NOT NULL,
  `sizeBytes` bigint unsigned NOT NULL,
  `contentHash` varchar(64),
  `rightsStatus` enum('unknown','self_owned','licensed','permission_pending','restricted') NOT NULL DEFAULT 'unknown',
  `rightsNote` text NOT NULL,
  `status` enum('uploaded','validating','normalizing','ready_for_analysis','analyzing','analyzed','failed') NOT NULL DEFAULT 'uploaded',
  `error` text,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `anime_source_file_key_unique` (`fileKey`),
  KEY `anime_source_project_idx` (`userId`, `projectId`, `id`)
);
--> statement-breakpoint

CREATE TABLE `comic_pages` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `projectId` bigint unsigned NOT NULL,
  `sourceId` bigint unsigned NOT NULL,
  `userId` bigint unsigned NOT NULL,
  `pageNumber` int NOT NULL,
  `fileKey` varchar(768) NOT NULL,
  `width` int,
  `height` int,
  `parseStatus` enum('pending','processing','ready','failed') NOT NULL DEFAULT 'pending',
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `comic_page_source_number_unique` (`sourceId`, `pageNumber`),
  KEY `comic_page_owner_project_idx` (`userId`, `projectId`)
);
--> statement-breakpoint

CREATE TABLE `comic_panels` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `projectId` bigint unsigned NOT NULL,
  `pageId` bigint unsigned NOT NULL,
  `userId` bigint unsigned NOT NULL,
  `panelNumber` int NOT NULL,
  `readingOrder` int NOT NULL,
  `boundsJson` text NOT NULL,
  `dialogue` longtext NOT NULL,
  `description` longtext NOT NULL,
  `reviewStatus` enum('candidate','confirmed','rejected') NOT NULL DEFAULT 'candidate',
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `comic_panel_page_number_unique` (`pageId`, `panelNumber`),
  KEY `comic_panel_owner_project_idx` (`userId`, `projectId`)
);
--> statement-breakpoint

CREATE TABLE `anime_characters` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `projectId` bigint unsigned NOT NULL,
  `userId` bigint unsigned NOT NULL,
  `name` varchar(120) NOT NULL,
  `identityDescription` longtext NOT NULL,
  `appearanceAnchors` longtext NOT NULL,
  `relationships` longtext NOT NULL,
  `reviewStatus` enum('candidate','confirmed','rejected') NOT NULL DEFAULT 'candidate',
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `anime_character_owner_project_idx` (`userId`, `projectId`)
);
--> statement-breakpoint

CREATE TABLE `video_segments` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `projectId` bigint unsigned NOT NULL,
  `sourceId` bigint unsigned NOT NULL,
  `userId` bigint unsigned NOT NULL,
  `startMs` int NOT NULL,
  `endMs` int NOT NULL,
  `description` longtext NOT NULL,
  `analysisJson` longtext NOT NULL,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `video_segment_source_time_idx` (`sourceId`, `startMs`),
  KEY `video_segment_owner_project_idx` (`userId`, `projectId`)
);
--> statement-breakpoint

CREATE TABLE `anime_shots` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `projectId` bigint unsigned NOT NULL,
  `userId` bigint unsigned NOT NULL,
  `sceneNumber` int NOT NULL,
  `shotNumber` int NOT NULL,
  `title` varchar(200) NOT NULL,
  `durationMs` int NOT NULL,
  `framing` varchar(80) NOT NULL,
  `cameraMovement` varchar(160) NOT NULL,
  `actionDescription` longtext NOT NULL,
  `prompt` longtext NOT NULL,
  `negativePrompt` longtext NOT NULL,
  `status` enum('draft','planned','assets_bound','keyframe_brief_ready','prompt_ready','qc_review','approved','exported') NOT NULL DEFAULT 'draft',
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `anime_shot_project_scene_number_unique` (`projectId`, `sceneNumber`, `shotNumber`),
  KEY `anime_shot_owner_project_idx` (`userId`, `projectId`)
);
