ALTER TABLE `users` ADD `session_version` integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `auth_oauth_states` (
	`state_hash` text PRIMARY KEY NOT NULL,
	`pkce_verifier` text NOT NULL,
	`return_to` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_auth_oauth_states_expires_at` ON `auth_oauth_states` (`expires_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `ordinary_image_outbox` (
	`job_id` text PRIMARY KEY NOT NULL REFERENCES `document_jobs`(`job_id`),
	`owner_id` text NOT NULL,
	`stream_id` text NOT NULL,
	`correlation_id` text NOT NULL,
	`created_at` text NOT NULL,
	`next_check_at` text NOT NULL,
	`recovery_checks` integer DEFAULT 0 NOT NULL CHECK(`recovery_checks` BETWEEN 0 AND 3),
	`closed_at` text,
	`resolution` text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `ordinary_image_outbox_due` ON `ordinary_image_outbox` (`closed_at`, `next_check_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `cron_run_receipts` (
	`run_id` text PRIMARY KEY NOT NULL,
	`cron` text NOT NULL,
	`step` text NOT NULL,
	`ok` integer NOT NULL CHECK(`ok` IN (0, 1)),
	`duration_ms` integer NOT NULL,
	`error_code` text,
	`recorded_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_cron_run_receipts_step_recorded` ON `cron_run_receipts` (`step`, `recorded_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `queue_dlq_incidents` (
	`incident_id` text PRIMARY KEY NOT NULL,
	`queue_name` text NOT NULL,
	`job_id` text NOT NULL,
	`attempts` integer NOT NULL,
	`last_status` integer,
	`error_code` text,
	`recorded_at` text NOT NULL,
	`resolved_at` text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_queue_dlq_incidents_unresolved` ON `queue_dlq_incidents` (`resolved_at`, `recorded_at`);
