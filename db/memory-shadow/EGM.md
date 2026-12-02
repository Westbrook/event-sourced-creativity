# Memory Shadow Schema (`db/memory-shadow`)

## Overview
SQLite DDL scripts defining the isolated, synthetic-only shadow memory schema and its associated review-job scheduling tables. Tables are partitioned by `(actor_user_id, custodian_id)` and enforce structural, JSON-shape, lifecycle, and anti-resurrection constraints directly in SQL.

## Interface
- `[0001_shadow_memory.sql:memory_shadow_schema]` — Table `(version INTEGER PRIMARY KEY, migration_hash TEXT NOT NULL, isolation TEXT NOT NULL)` tracking shadow schema version and isolation mode.
- `[0001_shadow_memory.sql:memory_shadow_partitions]` — Table keyed by `(actor_user_id, custodian_id)` with `generation` and `privacy_generation` integer counters (default `0`).
- `[0001_shadow_memory.sql:memory_shadow_atomic_guards]` — Table `(guard_id TEXT PRIMARY KEY NOT NULL, verified INTEGER NOT NULL)`.
- `[0001_shadow_memory.sql:memory_shadow_sources]` — Table keyed by `(actor_user_id, custodian_id, source_id)` storing `document_scope_id`, `source_json`, `expires_at`, and `state`; FK to `memory_shadow_partitions`.
- `[0001_shadow_memory.sql:memory_shadow_observations]` — Table keyed by `(actor_user_id, custodian_id, source_id)` storing `observation_json`; FK to `memory_shadow_sources`.
- `[0001_shadow_memory.sql:memory_shadow_records]` — Table keyed by `(actor_user_id, custodian_id, record_id)` storing `scope_id`, `version`, `state`, `expires_at`, and `metadata_json`; FK to `memory_shadow_partitions`.
- `[0001_shadow_memory.sql:memory_shadow_private_bodies]` — Table keyed by `(actor_user_id, custodian_id, record_id)` storing `body`; FK to `memory_shadow_records`.
- `[0001_shadow_memory.sql:memory_shadow_dependencies]` — Table keyed by `(actor_user_id, custodian_id, record_id, source_id)` storing `lineage_id`; FKs to `memory_shadow_records` and `memory_shadow_sources`.
- `[0001_shadow_memory.sql:memory_shadow_segments]` — Table keyed by `(actor_user_id, custodian_id, record_id)` storing `coverage_json`; FK to `memory_shadow_records`.
- `[0001_shadow_memory.sql:memory_shadow_suppressions]` — Table keyed by `(actor_user_id, custodian_id, suppression_id)` storing `suppression_json` and `created_at`; FK to `memory_shadow_partitions`.
- `[0001_shadow_memory.sql:memory_shadow_watermarks]` — Table keyed by `(actor_user_id, custodian_id, scope_id, recipe_version, stream_id)` storing `sequence`; FK to `memory_shadow_partitions`.
- `[0001_shadow_memory.sql:memory_shadow_reviews]` — Table keyed by `(actor_user_id, custodian_id, review_id)` storing `scope_id`, `recipe_version`, `plan_json`, `inventory_hash`, `output_hash`, and `committed_at`; FK to `memory_shadow_partitions`.
- `[0001_shadow_memory.sql:memory_shadow_index_outbox]` — Table keyed by `(actor_user_id, custodian_id, intent_id)` storing `record_id`, `record_version`, `operation`, `generation`, and `created_at`; FK to `memory_shadow_records`.
- `[0001_shadow_memory.sql:memory_shadow_sources_no_resurrection]` — `BEFORE UPDATE` trigger on `memory_shadow_sources`.
- `[0001_shadow_memory.sql:memory_shadow_records_no_resurrection]` — `BEFORE UPDATE` trigger on `memory_shadow_records`.
- `[0002_review_jobs.sql:memory_shadow_job_schema]` — Table `(version INTEGER PRIMARY KEY, migration_hash TEXT NOT NULL, isolation TEXT NOT NULL)`.
- `[0002_review_jobs.sql:memory_shadow_schedules]` — Table keyed by `(actor_user_id, custodian_id, scope_id, recipe_version)` storing schedule metadata, `time_zone`, `review_enabled`, `revision`, maintenance timestamps, `maintenance_status` (default `'unrun'`), and `maintenance_erased` (default `0`).
- `[0002_review_jobs.sql:memory_shadow_jobs]` — Table keyed by `(actor_user_id, custodian_id, scope_id, recipe_version, job_id)` with `UNIQUE(actor_user_id, custodian_id, scope_id, recipe_version, local_day)` and FK to `memory_shadow_schedules`.
- `[0002_review_jobs.sql:memory_shadow_one_active_review]` — Partial `UNIQUE INDEX` on `memory_shadow_jobs(actor_user_id, custodian_id, scope_id, recipe_version) WHERE status IN ('queued','running','retry')`.
- `[0002_review_jobs.sql:memory_shadow_review_runs]` — Table keyed by `run_id` tracking `trigger_kind`, `started_at`, `finished_at`, `status`, and integer counters (`registered_scopes`, `maintenance_erased`, `maintenance_deferred`, `admitted`, `completed`, `deferred`, `failed`, all default `0`).

## Invariants
- `[0001_shadow_memory.sql:memory_shadow_schema]` — Enforces `CHECK (version = 1)` and `CHECK (isolation = 'synthetic-only')`.
- `[0001_shadow_memory.sql:memory_shadow_partitions]` — Enforces `CHECK (generation >= 0)` and `CHECK (privacy_generation >= 0)`.
- `[0001_shadow_memory.sql:memory_shadow_atomic_guards]` — Enforces `CHECK (verified = 1)`.
- `[0001_shadow_memory.sql:memory_shadow_sources]` — Enforces `state IN ('active','erased','revoked','redacted','held-only')`, valid `source_json` whose `$.id` equals `source_id` and `$.state` equals `state`, and FK to `memory_shadow_partitions`.
- `[0001_shadow_memory.sql:memory_shadow_records]` — Enforces `version > 0`, `state IN ('active','superseded','erased')`, valid `metadata_json` with no `$.body` field and matching `$.id`, `$.version`, and `$.state`, and FK to `memory_shadow_partitions`.
- `[0001_shadow_memory.sql:memory_shadow_private_bodies]` — Enforces `length(CAST(body AS BLOB)) BETWEEN 1 AND 8192` and FK to `memory_shadow_records`.
- `[0001_shadow_memory.sql:memory_shadow_segments]` — Enforces valid `coverage_json` with neither `$.record` nor `$.body`, and FK to `memory_shadow_records`.
- `[0001_shadow_memory.sql:memory_shadow_watermarks]` — Enforces `sequence >= 0` and FK to `memory_shadow_partitions`.
- `[0001_shadow_memory.sql:memory_shadow_index_outbox]` — Enforces `operation IN ('upsert','delete')` and FK to `memory_shadow_records`.
- `[0001_shadow_memory.sql:memory_shadow_sources_no_resurrection]` — Rejects any `UPDATE` on `memory_shadow_sources` when `(OLD.state!='active' AND NEW.state='active') OR NEW.expires_at>OLD.expires_at` with `RAISE(ABORT,'retired_memory_source')`.
- `[0001_shadow_memory.sql:memory_shadow_records_no_resurrection]` — Rejects any `UPDATE` on `memory_shadow_records` when `OLD.state='erased' AND NEW.state!='erased'` with `RAISE(ABORT,'retired_memory_record')`.
- `[0002_review_jobs.sql:memory_shadow_job_schema]` — Enforces `CHECK(version=1)` and `CHECK(isolation='synthetic-only')`.
- `[0002_review_jobs.sql:memory_shadow_schedules]` — Enforces `review_enabled IN (0,1)`, `revision > 0`, `maintenance_status IN ('unrun','complete','deferred','error')`, and `maintenance_erased >= 0`.
- `[0002_review_jobs.sql:memory_shadow_jobs]` — Enforces valid `plan_json` with no `$.body`, `status IN ('queued','running','retry','completed','cancelled','failed')`, `max_attempts BETWEEN 1 AND 5`, `attempts BETWEEN 0 AND max_attempts`, `failure_code` in allowed enum when non-null, lease presence biconditional `(status='running')=(lease_token IS NOT NULL AND lease_expires_at IS NOT NULL)`, uniqueness per `(actor_user_id, custodian_id, scope_id, recipe_version, local_day)`, and FK to `memory_shadow_schedules`.
- `[0002_review_jobs.sql:memory_shadow_one_active_review]` — Allows at most one active job (`status IN ('queued','running','retry')`) per `(actor_user_id, custodian_id, scope_id, recipe_version)`.
- `[0002_review_jobs.sql:memory_shadow_review_runs]` — Enforces `trigger_kind IN ('manual','synthetic-scheduled')` and `status IN ('running','completed','error')`.

## Side Effects
- `[0001_shadow_memory.sql:statement-breakpoint]` — Creates 13 SQLite tables and 2 `BEFORE UPDATE` triggers (delimited by `--> statement-breakpoint`; no views, no DML, no cascade actions).
- `[0001_shadow_memory.sql:memory_shadow_sources_no_resurrection]` — Aborts violating `UPDATE` statements on `memory_shadow_sources` via `RAISE(ABORT,'retired_memory_source')`.
- `[0001_shadow_memory.sql:memory_shadow_records_no_resurrection]` — Aborts violating `UPDATE` statements on `memory_shadow_records` via `RAISE(ABORT,'retired_memory_record')`.
- `[0002_review_jobs.sql:statement-breakpoint]` — Creates 4 SQLite tables and 1 partial unique index (delimited by `--> statement-breakpoint`; no triggers, no views, no DML, no cascade actions).

## Verification
- Run: `pnpm test`
