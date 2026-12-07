-- Account approval: new sign-ups wait for an admin when REQUIRE_APPROVAL is on.
-- DEFAULT 'approved' backfills every existing account, so nobody is locked out by this upgrade; only rows
-- inserted with an explicit 'pending' (the sign-up hook) are held back. approved_at/approved_by are the audit trail.
ALTER TABLE `user` ADD `approval_status` text DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `approved_at` integer;--> statement-breakpoint
ALTER TABLE `user` ADD `approved_by` text;