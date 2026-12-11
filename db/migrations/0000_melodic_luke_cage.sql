CREATE TABLE `canon_changes` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`novelId` bigint unsigned NOT NULL,
	`chapterId` bigint unsigned NOT NULL,
	`characterId` bigint unsigned,
	`userId` bigint unsigned NOT NULL,
	`baseVersion` int NOT NULL,
	`kind` enum('fact','character_state','knowledge','event','foreshadowing','world_rule') NOT NULL,
	`title` varchar(255) NOT NULL,
	`content` text NOT NULL,
	`risk` enum('low','medium','high') NOT NULL DEFAULT 'low',
	`status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`reviewedAt` timestamp,
	CONSTRAINT `canon_changes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `canon_facts` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`novelId` bigint unsigned NOT NULL,
	`chapterId` bigint unsigned NOT NULL,
	`changeId` bigint unsigned NOT NULL,
	`userId` bigint unsigned NOT NULL,
	`kind` varchar(60) NOT NULL,
	`title` varchar(255) NOT NULL,
	`content` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `canon_facts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `chapter_versions` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`chapterId` bigint unsigned NOT NULL,
	`userId` bigint unsigned NOT NULL,
	`version` int NOT NULL,
	`content` longtext NOT NULL,
	`plan` longtext NOT NULL,
	`changeNote` varchar(255) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `chapter_versions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `chapters` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`novelId` bigint unsigned NOT NULL,
	`userId` bigint unsigned NOT NULL,
	`number` int NOT NULL,
	`title` varchar(200) NOT NULL,
	`summary` text NOT NULL,
	`plan` longtext NOT NULL,
	`content` longtext NOT NULL,
	`pov` varchar(120) NOT NULL,
	`hook` text NOT NULL,
	`wordTarget` int NOT NULL DEFAULT 2500,
	`status` enum('planned','draft','review','approved') NOT NULL DEFAULT 'planned',
	`version` int NOT NULL DEFAULT 1,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `chapters_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `characters` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`novelId` bigint unsigned NOT NULL,
	`userId` bigint unsigned NOT NULL,
	`name` varchar(120) NOT NULL,
	`role` varchar(120) NOT NULL,
	`goal` text NOT NULL,
	`fear` text NOT NULL,
	`secret` text NOT NULL,
	`personality` text NOT NULL,
	`appearance` longtext NOT NULL,
	`knowledge` longtext NOT NULL,
	`state` longtext NOT NULL,
	`status` enum('candidate','confirmed') NOT NULL DEFAULT 'confirmed',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `characters_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `draft_candidates` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`chapterId` bigint unsigned NOT NULL,
	`userId` bigint unsigned NOT NULL,
	`baseVersion` int NOT NULL,
	`content` longtext NOT NULL,
	`status` enum('pending','accepted','rejected') NOT NULL DEFAULT 'pending',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `draft_candidates_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `learning_briefs` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`researchId` bigint unsigned NOT NULL,
	`userId` bigint unsigned NOT NULL,
	`title` varchar(200) NOT NULL,
	`report` longtext NOT NULL,
	`principles` longtext NOT NULL,
	`avoidances` longtext NOT NULL,
	`status` enum('draft','confirmed') NOT NULL DEFAULT 'confirmed',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `learning_briefs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `novels` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`userId` bigint unsigned NOT NULL,
	`researchId` bigint unsigned,
	`learningBriefId` bigint unsigned,
	`title` varchar(180) NOT NULL,
	`genre` varchar(80) NOT NULL,
	`logline` text NOT NULL,
	`audience` varchar(180) NOT NULL,
	`promise` text NOT NULL,
	`conflict` text NOT NULL,
	`style` text NOT NULL,
	`originalityBoundary` text NOT NULL,
	`status` enum('planning','writing','completed','archived') NOT NULL DEFAULT 'planning',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `novels_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `plot_events` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`novelId` bigint unsigned NOT NULL,
	`chapterId` bigint unsigned,
	`userId` bigint unsigned NOT NULL,
	`title` varchar(200) NOT NULL,
	`storyTime` varchar(160) NOT NULL,
	`cause` text NOT NULL,
	`outcome` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `plot_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `research_findings` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`researchId` bigint unsigned NOT NULL,
	`sourceId` bigint unsigned NOT NULL,
	`userId` bigint unsigned NOT NULL,
	`type` enum('fact','inference','advice') NOT NULL,
	`title` varchar(255) NOT NULL,
	`content` text NOT NULL,
	`evidence` text NOT NULL,
	`confidence` varchar(40) NOT NULL,
	`sampleSize` int NOT NULL DEFAULT 1,
	`reviewStatus` enum('pending','confirmed','rejected') NOT NULL DEFAULT 'pending',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `research_findings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `research_projects` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`userId` bigint unsigned NOT NULL,
	`title` varchar(160) NOT NULL,
	`genre` varchar(80) NOT NULL,
	`audience` varchar(160) NOT NULL,
	`goal` text NOT NULL,
	`status` enum('collecting','analyzing','brief_ready','archived') NOT NULL DEFAULT 'collecting',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `research_projects_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `research_sources` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`researchId` bigint unsigned NOT NULL,
	`userId` bigint unsigned NOT NULL,
	`kind` enum('manual','file','url') NOT NULL,
	`title` varchar(255) NOT NULL,
	`author` varchar(160),
	`platform` varchar(120),
	`url` text,
	`fileKey` text,
	`rawText` longtext NOT NULL,
	`rightsNote` text NOT NULL,
	`permissionStatus` varchar(80) NOT NULL,
	`status` enum('ready','analyzing','analyzed','failed') NOT NULL DEFAULT 'ready',
	`contentHash` varchar(64) NOT NULL,
	`parserVersion` varchar(40) NOT NULL DEFAULT 'v1',
	`error` text,
	`fetchedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `research_sources_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `stored_files` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`key` varchar(768) NOT NULL,
	`ownerId` bigint unsigned NOT NULL,
	`name` varchar(255) NOT NULL,
	`size` int NOT NULL,
	`contentType` varchar(160) NOT NULL,
	`purpose` varchar(80) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `stored_files_id` PRIMARY KEY(`id`),
	CONSTRAINT `stored_files_key_unique` UNIQUE(`key`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`unionId` varchar(255) NOT NULL,
	`name` varchar(255),
	`email` varchar(320),
	`avatar` text,
	`role` enum('user','admin') NOT NULL DEFAULT 'user',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	`lastSignInAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_unionId_unique` UNIQUE(`unionId`)
);
--> statement-breakpoint
CREATE TABLE `visual_assets` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`novelId` bigint unsigned NOT NULL,
	`chapterId` bigint unsigned,
	`characterId` bigint unsigned,
	`userId` bigint unsigned NOT NULL,
	`kind` enum('character','location','scene','prop') NOT NULL,
	`title` varchar(200) NOT NULL,
	`description` longtext NOT NULL,
	`appearanceVersion` varchar(120) NOT NULL,
	`outfit` text NOT NULL,
	`composition` text NOT NULL,
	`lighting` text NOT NULL,
	`prompt` longtext NOT NULL,
	`negativePrompt` longtext NOT NULL,
	`fileKey` text,
	`status` enum('brief','ready','approved') NOT NULL DEFAULT 'brief',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `visual_assets_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `workflow_runs` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`userId` bigint unsigned NOT NULL,
	`researchId` bigint unsigned,
	`novelId` bigint unsigned,
	`type` varchar(80) NOT NULL,
	`title` varchar(200) NOT NULL,
	`status` enum('queued','running','waiting_approval','succeeded','failed','canceled') NOT NULL,
	`currentStep` varchar(160) NOT NULL,
	`progress` int NOT NULL DEFAULT 0,
	`summary` text NOT NULL,
	`error` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `workflow_runs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `world_rules` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`novelId` bigint unsigned NOT NULL,
	`userId` bigint unsigned NOT NULL,
	`title` varchar(180) NOT NULL,
	`category` varchar(100) NOT NULL,
	`content` text NOT NULL,
	`status` enum('candidate','confirmed') NOT NULL DEFAULT 'confirmed',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `world_rules_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `change_novel_idx` ON `canon_changes` (`novelId`);--> statement-breakpoint
CREATE INDEX `change_chapter_idx` ON `canon_changes` (`chapterId`);--> statement-breakpoint
CREATE INDEX `fact_novel_idx` ON `canon_facts` (`novelId`);--> statement-breakpoint
CREATE INDEX `version_chapter_idx` ON `chapter_versions` (`chapterId`);--> statement-breakpoint
CREATE INDEX `chapter_novel_idx` ON `chapters` (`novelId`);--> statement-breakpoint
CREATE INDEX `character_novel_idx` ON `characters` (`novelId`);--> statement-breakpoint
CREATE INDEX `draft_chapter_idx` ON `draft_candidates` (`chapterId`);--> statement-breakpoint
CREATE INDEX `brief_research_idx` ON `learning_briefs` (`researchId`);--> statement-breakpoint
CREATE INDEX `novel_owner_idx` ON `novels` (`userId`);--> statement-breakpoint
CREATE INDEX `event_novel_idx` ON `plot_events` (`novelId`);--> statement-breakpoint
CREATE INDEX `finding_research_idx` ON `research_findings` (`researchId`);--> statement-breakpoint
CREATE INDEX `research_owner_idx` ON `research_projects` (`userId`);--> statement-breakpoint
CREATE INDEX `source_research_idx` ON `research_sources` (`researchId`);--> statement-breakpoint
CREATE INDEX `source_owner_idx` ON `research_sources` (`userId`);--> statement-breakpoint
CREATE INDEX `file_owner_idx` ON `stored_files` (`ownerId`);--> statement-breakpoint
CREATE INDEX `visual_novel_idx` ON `visual_assets` (`novelId`);--> statement-breakpoint
CREATE INDEX `run_owner_idx` ON `workflow_runs` (`userId`);--> statement-breakpoint
CREATE INDEX `rule_novel_idx` ON `world_rules` (`novelId`);