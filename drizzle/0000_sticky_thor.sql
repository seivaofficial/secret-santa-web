CREATE TABLE `games` (
	`code` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`date` text NOT NULL,
	`budget` integer,
	`created_at` integer NOT NULL,
	`host_id` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`assignments` text
);
--> statement-breakpoint
CREATE TABLE `players` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`account` text NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`wish` text NOT NULL,
	`joined_at` integer NOT NULL,
	FOREIGN KEY (`code`) REFERENCES `games`(`code`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `players_by_account` ON `players` (`account`,`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `players_by_name` ON `players` (`code`,`name_key`);