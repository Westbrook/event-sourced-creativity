# Sync

## Overview
IndexedDB-backed device-local offline write-ahead queue for Canvas event batches with strict account/project/organization scope isolation, quota and age bounds, source-retirement fencing, deletion protection, and server-event reconciliation.

## Interface
- `[canvas-offline-queue.ts:QueuedCanvasBatch]` Exported types `QueuedCanvasBatch` and `CanvasQueueScope`.
- `[canvas-offline-queue.ts:CANVAS_OFFLINE_MAX_AGE_MS]` Exported queue limit constants: `CANVAS_OFFLINE_MAX_AGE_MS` (14 days), `CANVAS_OFFLINE_MAX_OPERATIONS` (10,000), and `CANVAS_OFFLINE_MAX_BYTES` (50 MiB).
- `[canvas-offline-queue.ts:canvasBatchBelongsToScope]` Exported scope-membership predicate for active, retired, and legacy stored batches.
- `[canvas-offline-queue.ts:CanvasOfflineQueue]` Exported queue class with methods `enqueueBatch`, `enqueue`, `listBatches`, `list`, `retireSource`, `reconcileRetired`, `removeBatch`, `remove`, `clearPersonalOwner`, and `summary`.
- `[canvas-offline-queue.ts:canvasOfflineQueue]` Exported default singleton instance of `CanvasOfflineQueue`.

## Invariants
- `[canvas-offline-queue.ts:validScope]` Requires non-empty `ownerId` and `projectId`; when `projectAccessId` is set, also requires non-empty `organizationId`, `historyOwnerId`, and `permissionEpoch`.
- `[canvas-offline-queue.ts:canvasBatchBelongsToScope]` Requires `validScope`; retired records must match `exactScope`, pass `retiredRecord` schema/acknowledgment checks, and have every acknowledgment bound to `scope.ownerId`/`scope.projectId`; scoped active records must match `exactScope` with every event matching `history_owner_id` and `project_id`; legacy records without `ownerId`/`projectId` are rejected for `projectAccessId` scopes and otherwise must prove owner/project on every event.
- `[canvas-offline-queue.ts:CanvasOfflineQueue.enqueueBatch]` Throws on invalid scope, empty or cross-scope events, stale caller or pending/failed source fence (`"canvas_source_retired"`), collision with retired batch ID, or exceeding 10,000 operations or 50 MB; stamps monotonic `actionSequence`, `client_event_id`, `client_action_sequence`, and `client_batch_index`; prefixes batch id with org/projectAccess/owner/epoch when `projectAccessId` is set; converts to content-free `withdrawnBatch` if caller/fence becomes stale during persistence.
- `[canvas-offline-queue.ts:CanvasOfflineQueue.retireSource]` Replaces event payloads with content-free `sourceRetired` tombstones, aborts overlapping `#deletions` transactions and restores deleted tombstones only when their key is absent (never overwriting newer records), validates optional `EventWriteAcknowledgment` receipts strictly (capping stored acknowledgments at `requested.length + 1`), and marks `fence.failed = true` on failure or erasure race.
- `[canvas-offline-queue.ts:CanvasOfflineQueue.reconcileRetired]` Deletes a retired tombstone only when `options.current` is a function returning `true`, no fence is pending/failed, all requested `clientEventIds` are non-null and unique, and each matches exactly one `CreativeEvent` with matching `type`, `actor` (`"user"` or `"user:" + ownerId`), `project_id`, `history_owner_id`, non-empty `eventId`, and safe non-negative `sequence`.
- `[canvas-offline-queue.ts:CanvasOfflineQueue.removeBatch]` Never removes retired records or batches covered by an active source fence (`fence.all` or `fence.ids`).
- `[canvas-offline-queue.ts:CanvasOfflineQueue.clearPersonalOwner]` Increments `#erasureVersions` for `ownerId` and deletes only personal records (`!projectAccessId` or legacy records with matching `history_owner_id`), preserving organization/project-access records and other principals' data.
- `[canvas-offline-queue.ts:CanvasOfflineQueue.listBatches]` Deletes expired (`>= 14` days or non-finite `createdAt`) non-retired, non-fenced batches, masks stale/fenced batches as `withdrawnBatch`, and sorts deterministically by `(actionSequence, createdAt, id)`; `[canvas-offline-queue.ts:CanvasOfflineQueue.summary]` flags `warning` at `>= 80%` and `full` at `>= 100%` of operation or byte caps.

## Side Effects
- `[canvas-offline-queue.ts:openDatabase]` Opens IndexedDB database `"canvas-offline-queue-v1"` (version `2`) and creates object store `"events"` (`keyPath: "id"`) on upgrade.
- `[canvas-offline-queue.ts:transact]` Executes IndexedDB `readwrite` transactions (`getAll`, `put`, `delete`), aborts transactions on error/retirement, and closes database connections.
- `[canvas-offline-queue.ts:CanvasOfflineQueue]` Mutates module-level `nextActionSequence` counter, calls `crypto.randomUUID()`, and mutates private `#sourceFences`, `#deletions`, and `#erasureVersions` Maps.

## Verification
- Run: `pnpm test`
