# Database Operations DDL (`db/operations`)

## Overview
Idempotent operational SQLite DDL scripts for administrative budget-hold disposition governance and optional companion ordinary-image queue outbox tracking. Both scripts define schema objects only (no standalone `SELECT` or DML statements).

## Interface
- `[budget-hold-dispositions.sql:budget_hold_dispositions]` — Table with 11 `TEXT NOT NULL` columns (`disposition_id` PRIMARY KEY, `operator_id`, `job_id`, `correlation_id`, `token_reservation_id`, `cost_reservation_id`, `command_sha256`, `record_sha256`, `record_json`, `event_id`, `created_at`).
- `[budget-hold-dispositions.sql:budget_hold_dispositions_token_reservation_id_unique]` — Unique index on `budget_hold_dispositions(token_reservation_id)`.
- `[budget-hold-dispositions.sql:budget_hold_dispositions_cost_reservation_id_unique]` — Unique index on `budget_hold_dispositions(cost_reservation_id)`.
- `[budget-hold-dispositions.sql:budget_hold_dispositions_event_id_unique]` — Unique index on `budget_hold_dispositions(event_id)`.
- `[budget-hold-dispositions.sql:idx_hold_dispositions_job_attempt]` — Unique index on `budget_hold_dispositions(job_id, correlation_id)`.
- `[budget-hold-dispositions.sql:budget_hold_dispositions_no_update]` — `BEFORE UPDATE` trigger on `budget_hold_dispositions`.
- `[budget-hold-dispositions.sql:budget_hold_dispositions_no_delete]` — `BEFORE DELETE` trigger on `budget_hold_dispositions`.
- `[budget-hold-dispositions.sql:budget_hold_dispositions_no_replace]` — `BEFORE INSERT` collision-blocking trigger on `budget_hold_dispositions`.
- `[budget-hold-dispositions.sql:budget_reservations_disposition_no_insert]` — `BEFORE INSERT` guard trigger on external table `budget_reservations`.
- `[budget-hold-dispositions.sql:budget_reservations_disposition_no_update]` — `BEFORE UPDATE` guard trigger on external table `budget_reservations`.
- `[budget-hold-dispositions.sql:budget_reservations_disposition_no_delete]` — `BEFORE DELETE` guard trigger on external table `budget_reservations`.
- `[budget-hold-dispositions.sql:cost_budget_reservations_disposition_no_insert]` — `BEFORE INSERT` guard trigger on external table `cost_budget_reservations`.
- `[budget-hold-dispositions.sql:cost_budget_reservations_disposition_no_update]` — `BEFORE UPDATE` guard trigger on external table `cost_budget_reservations`.
- `[budget-hold-dispositions.sql:cost_budget_reservations_disposition_no_delete]` — `BEFORE DELETE` guard trigger on external table `cost_budget_reservations`.
- `[ordinary-image-queue.sql:ordinary_image_outbox]` — Table `(job_id TEXT PRIMARY KEY REFERENCES document_jobs(job_id), owner_id TEXT NOT NULL, stream_id TEXT NOT NULL, correlation_id TEXT NOT NULL, created_at TEXT NOT NULL, next_check_at TEXT NOT NULL, recovery_checks INTEGER NOT NULL DEFAULT 0 CHECK(recovery_checks BETWEEN 0 AND 3), closed_at TEXT, resolution TEXT)`.
- `[ordinary-image-queue.sql:ordinary_image_outbox_due]` — Index on `ordinary_image_outbox(closed_at, next_check_at)`.

## Invariants
- `[budget-hold-dispositions.sql:L1-L2]` — Script is idempotent administrative DDL (`IF NOT EXISTS` throughout), matches migration `0036` table/index definitions and immutable guards, and never releases reservations.
- `[budget-hold-dispositions.sql:budget_hold_dispositions]` — All 11 columns are `NOT NULL`; `disposition_id` is `PRIMARY KEY`; `token_reservation_id`, `cost_reservation_id`, `event_id`, and `(job_id, correlation_id)` are each globally unique via unique indexes.
- `[budget-hold-dispositions.sql:budget_hold_dispositions_no_update]` — `budget_hold_dispositions` is strictly append-only; any `UPDATE` aborts with `RAISE(ABORT,'hold_dispositions_are_append_only')`.
- `[budget-hold-dispositions.sql:budget_hold_dispositions_no_delete]` — `budget_hold_dispositions` is strictly append-only; any `DELETE` aborts with `RAISE(ABORT,'hold_dispositions_are_append_only')`.
- `[budget-hold-dispositions.sql:budget_hold_dispositions_no_replace]` — Any `INSERT` / `REPLACE` colliding on `disposition_id`, `token_reservation_id`, `cost_reservation_id`, `event_id`, or `(job_id, correlation_id)` aborts with `RAISE(ABORT,'hold_dispositions_are_append_only')`.
- `[budget-hold-dispositions.sql:budget_reservations_disposition_no_insert]` — Any `INSERT`, `UPDATE`, or `DELETE` on `budget_reservations` referencing a `reservation_id` present in `budget_hold_dispositions.token_reservation_id` aborts with `RAISE(ABORT,'administrative_disposition_requires_review')` (enforced across `budget_reservations_disposition_no_insert`, `budget_reservations_disposition_no_update`, and `budget_reservations_disposition_no_delete`).
- `[budget-hold-dispositions.sql:cost_budget_reservations_disposition_no_insert]` — Any `INSERT`, `UPDATE`, or `DELETE` on `cost_budget_reservations` referencing a `reservation_id` present in `budget_hold_dispositions.cost_reservation_id` aborts with `RAISE(ABORT,'administrative_disposition_requires_review')` (enforced across `cost_budget_reservations_disposition_no_insert`, `cost_budget_reservations_disposition_no_update`, and `cost_budget_reservations_disposition_no_delete`).
- `[ordinary-image-queue.sql:L1-L2]` — Optional, default-off companion migration performs no historical enrollment; rows in `ordinary_image_outbox` are ownership tombstones and must never be deleted to fall back to browser execution.
- `[ordinary-image-queue.sql:ordinary_image_outbox]` — `job_id` references `document_jobs(job_id)`; `recovery_checks` defaults to `0` and is constrained by `CHECK(recovery_checks BETWEEN 0 AND 3)`.

## Side Effects
- `[budget-hold-dispositions.sql:budget_hold_dispositions]` — Idempotently creates table `budget_hold_dispositions`, 4 unique indexes, 3 append-only triggers on `budget_hold_dispositions`, and 6 review-guard triggers on existing tables `budget_reservations` and `cost_budget_reservations`.
- `[ordinary-image-queue.sql:ordinary_image_outbox]` — Idempotently creates table `ordinary_image_outbox` and index `ordinary_image_outbox_due` (no row mutations or historical enrollment).

## Verification
- Run: `pnpm test`
