# Realtime (`worker/realtime`)

## Overview
Pure server-side admission validation for Forma's realtime canvas event stream. Defines the admitted set of persisted canvas user events, identifies the commutative subset, and rejects ephemeral presence fields or structurally malformed event payloads before append.

## Interface
- `[canvas-admission.ts:CANVAS_USER_EVENT_TYPES]`: Readonly tuple of 26 admitted canvas user event types (`CanvasCreated`, `CanvasRenamed`, `CanvasRemoved`, `CanvasRestored`, `CanvasItemPlaced`, `CanvasReferenceCreated`, `CanvasItemRemoved`, `CanvasItemRestored`, `CanvasArrangementCreated`, `CanvasArrangementRemoved`, `CanvasArrangementRestored`, `CanvasRegisterSet`, `CanvasTextApplied`, `CanvasLockAcquired`, `CanvasLockReleased`, `StrokeAdded`, `StrokeErased`, `ContextSetFormalized`, `CanvasInteractionRecorded`, `ProposalAccepted`, `ProposalRejected`, `ProposalRestored`, `VoteCast`, `MembershipAdded`, `MembershipRemoved`, `BlockRehomed`).
- `[canvas-admission.ts:CANVAS_COMMUTATIVE_EVENT_TYPES]`: Readonly tuple of 10 commutative canvas event types (`CanvasArrangementCreated`, `CanvasArrangementRemoved`, `CanvasArrangementRestored`, `CanvasRegisterSet`, `CanvasTextApplied`, `StrokeAdded`, `StrokeErased`, `CanvasLockAcquired`, `CanvasLockReleased`, `VoteCast`).
- `[canvas-admission.ts:validateCanvasEvent]`: Pure validator `(item: { type?: string; payload?: Record<string, unknown> }) => string | null` returning `null` when valid (or when `type` is outside `CANVAS_USER_EVENT_TYPES`) and a machine-readable rejection code string on violation.

## Invariants
- `[canvas-admission.ts:validateCanvasEvent]`: Event types outside `CANVAS_USER_EVENT_TYPES` bypass validation and return `null`.
- `[canvas-admission.ts:validateCanvasEvent]`: Ephemeral presence keys matching `/cursor_trail|pointer_path|raw_pointer|raw_keys|raw_input/i` at top level of `payload` are rejected with `'ephemeral_presence_must_not_be_persisted'`.
- `[canvas-admission.ts:id]`: All validated identifier fields must match `/^[a-z0-9][a-z0-9:_-]{0,127}$/i` (1–128 characters).
- `[canvas-admission.ts:hlc]`: Hybrid logical clock (`operation.hlc`) objects require finite numeric `pt` and `c` plus a valid `id(site)`.
- `[canvas-admission.ts:validateCanvasEvent]`: `CanvasCreated` requires valid `canvas_id`, `project_id`, and non-empty trimmed `name` (`'canvas_project_and_name_required'`); all other `Canvas*` event types except `CanvasInteractionRecorded` require a valid `canvas_id` (`'canvas_id_required'`).
- `[canvas-admission.ts:validateCanvasEvent]`: `CanvasInteractionRecorded` requires valid `project_id`, an `interaction_id` accepted by `isCanvasInteractionId` (`'invalid_canvas_interaction'`), and `category` matching `CANVAS_INTERACTION_DEFINITIONS.get(interaction_id)?.category` (`'invalid_canvas_interaction_category'`).
- `[canvas-admission.ts:validateCanvasEvent]`: `CanvasItemPlaced`, `CanvasReferenceCreated`, `CanvasItemRemoved`, `CanvasItemRestored`, `CanvasLockAcquired`, and `CanvasLockReleased` require a valid `item_id ?? reference_item_id` (`'canvas_item_id_required'`); `CanvasItemPlaced` additionally requires valid `source_id` and `source_kind` in `['block','document','output','artifact','reference','sketch','context']` (`'canvas_source_required'`).
- `[canvas-admission.ts:validateCanvasEvent]`: `CanvasLockAcquired` requires valid `holder_id` and finite `lease_ms` in `[1000, 60000]` (`'invalid_canvas_lock_lease'`); `CanvasLockReleased` requires valid `holder_id` (`'invalid_canvas_lock_holder'`).
- `[canvas-admission.ts:validateCanvasEvent]`: `CanvasArrangementCreated` requires valid `arrangement_id`, `item_ids` (2–500 valid IDs), `kind` in `['grid','row','column','type','match-size']`, and `frames`/`previous_frames` matching `item_ids.length` (`'invalid_canvas_arrangement'`), with each frame having valid `item_id`, finite `x`/`y`/`w`/`h`, and `w > 0`, `h > 0` (`'invalid_canvas_arrangement_frame'`); `match-size` additionally requires `size_modifier` in `['minimum','average','maximum']` and finite `target_width`/`target_height` (`'invalid_canvas_match_size_arrangement'`). `CanvasArrangementRemoved` and `CanvasArrangementRestored` require valid `arrangement_id` (`'canvas_arrangement_id_required'`).
- `[canvas-admission.ts:validateCanvasEvent]`: `CanvasRegisterSet` requires valid `operation.object.item_id`, `operation.prop` in `['x','y','w','h','rot','z','visible']`, and valid `hlc(operation.hlc)` (`'invalid_canvas_register_operation'`).
- `[canvas-admission.ts:validateCanvasEvent]`: `CanvasTextApplied` caps `operation.ops` to an array of at most 4000 entries (`'invalid_canvas_text_operation'`); `StrokeAdded` requires `operation.stroke.points` to be 4–4000 finite numbers (`'invalid_canvas_stroke'`); `StrokeErased` requires truthy `operation.target` or valid `stroke_id` (`'stroke_target_required'`).
- `[canvas-admission.ts:validateCanvasEvent]`: `ContextSetFormalized` requires valid `context_set_id` and 1–500 `item_ids` (`'formalized_context_items_required'`); when `composite === true`, it requires non-empty trimmed `name` and `target ?? name`, `role` in `COMBINED_CONTEXT_ROLES`, `application` in `COMBINED_CONTEXT_APPLICATIONS`, and finite `relativity` in `[0, 1]` (`'invalid_combined_context_semantics'`).
- `[canvas-admission.ts:validateCanvasEvent]`: `ProposalAccepted`/`ProposalRejected`/`ProposalRestored` require valid `proposal_id` (`'proposal_id_required'`); `MembershipAdded` requires valid `membership_id`, `canvas_id`, `project_id`, `principal_type` in `['user','team']`, and `role` in `['viewer','commenter','editor','owner']` (`'invalid_canvas_membership'`); `MembershipRemoved` requires valid `membership_id`, `canvas_id`, and `project_id` (`'invalid_canvas_membership_removal'`); `BlockRehomed` requires valid `block_id`, `project_id`, and `from_project_id` (`'invalid_block_rehome'`).

## Side Effects
- None

## Verification
- Run: `pnpm test`
