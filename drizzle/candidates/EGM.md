# Candidate Migrations (`drizzle/candidates`)

## Overview
Unjournaled candidate additive SQLite schemas supporting local v19 creation, lexical search, and semantic indexing development and disposable SQLite tests. These files sit intentionally outside `drizzle/meta/_journal.json` and do not modify the held deployed baseline; filenames and prospective numbering do not signify database application.

## Interface
- `[README.md:candidate_migrations_overview]` — Documents candidate status outside the release migration journal, rollout qualification requirements, and prospective scope of `0074_still_creation.sql` and `0075_still_creation_search.sql`.
- `[0074_still_creation.sql:creation_drafts]` — Table keyed by `draft_id` storing actor/scope draft state (`active`, `discarded`, `applied`), `destination_json`, `revision`, `content_id`, `expires_at`, `operation_id`, `receipt_id`, timestamps, and `verified`.
- `[0074_still_creation.sql:creation_draft_content_versions]` — Table keyed by `(draft_id, revision)` with unique `content_id` and `actor_user_id`.
- `[0074_still_creation.sql:creation_drafts_actor_scope]` — Index on `creation_drafts(actor_user_id, scope_key, expires_at)`.
- `[0074_still_creation.sql:creation_operations]` — Table keyed by `operation_id` tracking `interpretation` and `commit` operations through states `prepared`, `executing`, `review`, `applied`, `failed`.
- `[0074_still_creation.sql:creation_operations_draft]` — Index on `creation_operations(actor_user_id, scope_key, draft_id, draft_revision)`.
- `[0074_still_creation.sql:creation_write_assertions]` — Table `(assertion_id TEXT PRIMARY KEY NOT NULL, verified INTEGER NOT NULL CHECK(verified=1))`.
- `[0075_still_creation_search.sql:creation_search_builds]` — Table keyed by `(partition_key, index_version, page_end)` storing `content_id`.
- `[0075_still_creation_search.sql:creation_search_build_members]` — Table keyed by `(partition_key, index_version, source_id)` storing `content_id`.
- `[0075_still_creation_search.sql:creation_search_build_ready]` — Table keyed by `partition_key` storing `index_version` and `expected`.
- `[0075_still_creation_search.sql:creation_search_jobs]` — Table keyed by `partition_key` storing `actor_user_id`, `permission_epoch`, `next_run`, `lease_until`, `attempts`, and `last_error`.
- `[0075_still_creation_search.sql:creation_search_partitions]` — Table keyed by `partition_key` storing `custody`, `project_id`, `owner_id`, `project_access_id`, `content_version`, `index_version`, `expected`, backfill progress, `invalidated`, and `updated_at`; indexed by `creation_search_partition_owner(owner_id, project_id)` and `creation_search_partition_access(project_access_id)`.
- `[0075_still_creation_search.sql:creation_search_records]` — Table keyed by `(partition_key, source_id)` storing `kind` (`project`, `document`, `idea`), `revision`, `content_hash`, `content_id`, `source_version`, semantic model/revision fields, and `tombstone`; indexed by `creation_search_source_version(partition_key, source_version, tombstone)`.
- `[0075_still_creation_search.sql:creation_search_terms]` — Table keyed by `(partition_key, term_hash, source_id)` storing lexical postings (no virtual/FTS5 tables exist in this directory).
- `[0075_still_creation_search.sql:creation_search_events_insert]` — Twelve `AFTER INSERT` / `AFTER UPDATE` / `AFTER DELETE` invalidation triggers across `events`, `event_private_payloads`, `project_resource_scopes`, and `project_event_scopes` (`creation_search_{events,secrets,resources,project_events}_{insert,update,delete}`).
- `[still_semantic_index.sql:creation_index_enrollments]` — Table keyed by `custody` storing `enabled`, `policy_epoch`, `expires`, and `daily_token_limit`.
- `[still_semantic_index.sql:creation_index_fences]` — Table `(id INTEGER NOT NULL CHECK(id=1))`.
- `[still_semantic_index.sql:creation_index_work]` — Table keyed by `job_key` storing semantic indexing work queue entries; indexed by `creation_index_due(state, due, priority, touched)`.
- `[still_semantic_index.sql:creation_index_discovery]` — Table keyed by `scope_key` tracking `generation`, `cursor`, and `touched`.
- `[still_semantic_index.sql:creation_index_projection]` — Table keyed by `(partition_key, generation, entity_id)` storing `kind` and `content_id`.
- `[still_semantic_index.sql:creation_index_sources]` — Table keyed by `(partition_key, source_id, representation)` tracking `generation`, `revision`, `expected`, `completed`, `cursor`, `published`, and `expires`.
- `[still_semantic_index.sql:creation_index_objects]` — Table keyed by `object_key` tracking staged/retired/erased semantic index objects; indexed by `creation_index_objects_partition(partition_key, generation, source_id, state)` and `creation_index_objects_erasure(state, erase_due, write_until)`.
- `[still_semantic_index.sql:creation_index_members]` — Table keyed by `(object_key, vector_offset)` storing `source_id`, `revision`, `start_offset`, and `end_offset`; indexed by `creation_index_members_source(source_id, object_key)`.
- `[still_semantic_index.sql:creation_index_runs]` — Table keyed by `run_id` tracking indexing run outcomes, resource counters, and `error_class`.
- `[still_semantic_index.sql:creation_index_attempts]` — Table keyed by `attempt_id` tracking per-attempt `job_key`, `lease_token`, `custody`, `token_reservation`, and `outcome`.
- `[still_semantic_index.sql:creation_index_enrollment_inserted]` — Thirty-seven triggers spanning `creation_index_enrollments` (3), `events` (3), 9 policy/membership/governance tables (27 `creation_index_policy_*_{insert,update,delete}` triggers), `users` (2: `creation_index_owner_changed`, `creation_index_owner_deleted`), and `creation_search_partitions` (2: `creation_index_partition_changed`, `creation_index_partition_insert`).

## Invariants
- `[README.md:candidate_migration_boundary]` — Candidate migrations stay outside the release migration journal and must not alter the held deployed baseline; promotion requires qualifying target database and provider/index configuration, sequence reconciliation, and approved migration release review.
- `[still_semantic_index.sql:header_comment]` — Unjournaled candidate requiring reconciled creation search schema and explicit deployment approval.
- `[0074_still_creation.sql:creation_drafts]` — Enforces `revision >= 1`, `state IN ('active','discarded','applied')`, `verified = 1`, and `state <> 'active' OR content_id IS NOT NULL`.
- `[0074_still_creation.sql:creation_draft_content_versions]` — Enforces composite `PRIMARY KEY(draft_id, revision)` and `content_id UNIQUE NOT NULL`.
- `[0074_still_creation.sql:creation_operations]` — Enforces `kind IN ('interpretation','commit')`, `state IN ('prepared','executing','review','applied','failed')`, and `verified = 1`.
- `[0074_still_creation.sql:creation_write_assertions]` — Enforces `verified = 1`.
- `[0075_still_creation_search.sql:creation_search_records]` — Enforces `kind IN ('project','document','idea')` and `tombstone DEFAULT 0`.
- `[still_semantic_index.sql:creation_index_enrollments]` — Enforces `CHECK(daily_token_limit > 0)` and `enabled DEFAULT 0`.
- `[still_semantic_index.sql:creation_index_fences]` — Enforces `CHECK(id = 1)` (no `PRIMARY KEY` constraint declared).

## Side Effects
- `[0074_still_creation.sql:DDL]` — Idempotently creates 4 tables and 2 indexes (`IF NOT EXISTS`).
- `[0075_still_creation_search.sql:DDL]` — Idempotently creates 7 tables and 3 indexes (`IF NOT EXISTS`), and drops (`DROP TRIGGER IF EXISTS`) and recreates 12 triggers.
- `[0075_still_creation_search.sql:creation_search_events_insert]` — Triggers on `events`, `event_private_payloads`, `project_resource_scopes`, and `project_event_scopes` mutate `creation_search_partitions` (`SET invalidated=1, index_version=index_version+1`) when matching authoring/resource/scope rows are inserted, updated, or deleted.
- `[still_semantic_index.sql:DDL]` — Idempotently creates 10 tables, 4 indexes, and 37 triggers (`IF NOT EXISTS`).
- `[still_semantic_index.sql:creation_index_enrollment_inserted]` — Enrollment triggers invalidate matching `creation_search_partitions` rows and (on insert) upsert `creation_index_discovery(scope_key='*')`.
- `[still_semantic_index.sql:creation_index_admit_events_insert]` — Event admission triggers upsert `creation_index_discovery(scope_key=stream_id)` for qualifying `creative:*` `Block`/`Document`/`Project` events (excluding `ProjectOpened`/`DocumentOpened`).
- `[still_semantic_index.sql:creation_index_policy_organization_projects_insert]` — All 27 policy triggers across `organization_projects`, `organization_memberships`, `project_memberships`, `project_migration_states`, `organizations`, `capability_grants`, `organization_security_policies`, `organization_identity_bindings`, and `organization_retention_policies` unconditionally invalidate all rows in `creation_search_partitions` and increment `creation_index_discovery(scope_key='*')`.
- `[still_semantic_index.sql:creation_index_owner_changed]` — `users` update/delete triggers invalidate matching `creation_search_partitions` rows by `owner_id`.
- `[still_semantic_index.sql:creation_index_partition_insert]` — `AFTER INSERT ON creation_search_partitions` trigger executes `INSERT OR IGNORE INTO creation_index_work(...)` (`projection:<partition_key>`) only.
- `[still_semantic_index.sql:creation_index_partition_changed]` — `AFTER UPDATE OF index_version ON creation_search_partitions` trigger executes an `ON CONFLICT DO UPDATE` upsert on `creation_index_work` (`projection:<partition_key>`), retires non-erased `creation_index_objects` rows (`erase_due=unixepoch()+900`), and resets `creation_index_sources.published=0`.

## Verification
- Run: `pnpm test`
