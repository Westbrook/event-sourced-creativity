# Operations Application

## Overview
Operations application entry, role-scoped platform oversight and provider readiness dashboards, specialist capability delegation management, Canvas release governance approval plane, and Canvas sync/offline-queue inspector.

## Interface
- `[entry.ts:loadOperationsRoute]` Exported async route loader mapping `/operations/access`, `/operations/providers`, `/operations/canvas`, and fallback overview via `routePathname`.
- `[entry.ts:FormaOperationsApplication]` Exported custom element `<forma-operations-application>` extending `FormaPresentationalElement` that renders the operations view for `routePathname(location.pathname)`.
- `[overview.ts:FormaOperationsOverview]` Exported custom element `<forma-operations-overview>` extending `FormaRoleDashboard` bound to `/api/portfolio/operations/overview`.
- `[providers.ts:FormaOperationsProviders]` Exported custom element `<forma-operations-providers>` extending `FormaRoleDashboard` bound to `/api/portfolio/operations/providers`.
- `[access-management.ts:FormaAccessManagement]` Exported custom element `<forma-access-management>` extending `FormaPresentationalElement` with `captureCommandDeparture()` for listing, granting, and revoking specialist capabilities.
- `[canvas-governance.ts:FormaCanvasGovernance]` Exported custom element `<forma-canvas-governance>` extending `FormaPresentationalElement` with `captureCommandDeparture()` for inspecting and approving/revoking Canvas release requirements (`trust_safety`, `counsel`, `second_image_adapter`).
- `[canvas-sync-inspector.ts:CanvasSyncInspector]` Exported custom element `<forma-canvas-sync-inspector>` extending `FormaElement` displaying durable canvas event metrics, image presentation signals, HLC register collisions, advisory locks, and local offline queue status.

## Invariants
- `[access-management.ts:SPECIALIST_CAPABILITIES]` Restricts grantable capabilities to `FORMA_CAPABILITIES` required by at least one `APPLICATIONS` entry and prefixed with `product.`, `evaluation.synthetic.`, `evaluation.qualification.`, `design.`, or `engineering.`.
- `[access-management.ts:FormaAccessManagement.#currentOwner]` Binds all reads and mutations to a connected element with matching session object, `userId`, `permissionEpoch`, `audience === "operations"`, capability `platform.identity.manage`, exact route `/operations/access` (trailing slashes trimmed in `#open`), and `#generation`; boundary drift calls `#retire()` and sets `#issue = "access.unavailable"`.
- `[access-management.ts:FormaAccessManagement.#load]` Requires both `/api/admin/users` and `/api/platform/access` responses to pass `validUser`/`validGrant` before atomically publishing lists, fences stale responses via `#readRevision`, marks `401`/`403` as `access.unavailable`, and updates `#cleanChoice` only when current selection was unchanged.
- `[access-management.ts:FormaAccessManagement.#change]` Serializes mutations through `#canChange`, reloads on `403` action refusals (`self_privilege_escalation_forbidden`, `self_privilege_revocation_forbidden`, `capability_delegation_forbidden`, `administrator_approval_required`) or `400`/`404`/`409`/`422` errors, and sets non-idempotent failures to `phase = "uncertain"` without retrying.
- `[access-management.ts:FormaAccessManagement.captureCommandDeparture]` Blocks departure (`next.lifecycle.currentWorkOpen`) when a mutation is `pending` or local user/capability selection diverges from `#cleanChoice`, but does not block on `uncertain` mutation or `access.unavailable`.
- `[access-management.ts:FormaAccessManagement.#grant]` and `[access-management.ts:FormaAccessManagement.#revoke]` Guard dispatch on `#canChange`, target user membership in `#users`, capability membership in `SPECIALIST_CAPABILITIES`, or `grantId` membership in `#grants`.
- `[canvas-governance.ts:FormaCanvasGovernance.#canApprove]` Gates approval, revocation, and discard controls on `platformSession.get()?.capabilities.includes("platform.release.approve")`.
- `[canvas-governance.ts:FormaCanvasGovernance.#approve]` and `[canvas-governance.ts:FormaCanvasGovernance.#revoke]` Prevent concurrent saves via `#currentSaving`, verify `departure.current()` (connection, session identity, serialized authority tuple, and pathname+search) across awaits, and require exact `confirmation = "I understand, record this Canvas approval"`.
- `[canvas-governance.ts:FormaCanvasGovernance.#adapterCard]` Locks `second_image_adapter` approval unless server-retained `evaluation?.passed` is `true` and non-empty `contractRef` is entered; adapter/model/evaluation/receipt/corpus inputs are `readonly`.
- `[canvas-governance.ts:FormaCanvasGovernance.captureCommandDeparture]` Blocks departure (`next.lifecycle.currentWorkOpen`) while `#currentSaving` is active or when `#canApprove` and any unapproved requirement has a non-empty `contractRef` or modified evidence relative to `#cleanEvidence`.
- `[canvas-governance.ts:FormaCanvasGovernance.#discardEvidence]` Resets only connected, owned approval forms for unapproved requirements in current `#governance.requirements` when `current()` and `#canApprove` hold and not saving that item.
- `[canvas-sync-inspector.ts:CanvasSyncInspector.#readQueue]` Queries `canvasOfflineQueue.summary` only when `typeof indexedDB !== "undefined"`, `ownerId`, and `projectId` are present, ignoring storage errors so server-backed sync inspection stays available.
- `[canvas-sync-inspector.ts:CanvasSyncInspector.render]` Filters canvas events with `/^(Canvas|Stroke|ContextSet|Proposal|Membership|Vote)/`, computes colliding `CanvasRegisterSet` keys (`count > 1`) sorted descending, caps rendered signals/collisions to 20, and shows an alert when `#queue.warning` is `true`.

## Side Effects
- `[entry.ts:FormaOperationsApplication]` Registers `<forma-operations-application>` via `customElements.define`; `[entry.ts:loadOperationsRoute]` performs dynamic `import()` of route modules.
- `[overview.ts:FormaOperationsOverview]` Registers `<forma-operations-overview>` via `customElements.define`.
- `[providers.ts:FormaOperationsProviders]` Registers `<forma-operations-providers>` via `customElements.define`.
- `[access-management.ts:FormaAccessManagement]` Registers `<forma-access-management>` via `customElements.define`; `connectedCallback`/`disconnectedCallback` subscribe/unsubscribe `platformSession` and add/remove `window` `popstate` and `forma-route-changed` listeners.
- `[access-management.ts:FormaAccessManagement.#load]` Fetches `GET /api/admin/users` and `GET /api/platform/access`; `[access-management.ts:FormaAccessManagement.#change]` sends `POST /api/platform/access` and `DELETE /api/platform/access/:grantId`.
- `[canvas-governance.ts:FormaCanvasGovernance]` Registers `<forma-canvas-governance>` via `customElements.define`; `#load` consumes `consumeRoutePrefetch("/api/canvas-governance")` or calls `GET /api/canvas-governance`; `#approve` and `#revoke` send `POST /api/canvas-governance`.
- `[canvas-sync-inspector.ts:CanvasSyncInspector]` Registers `<forma-canvas-sync-inspector>` via `customElements.define`, side-effect imports `../../components/area-navigation`, reads IndexedDB via `canvasOfflineQueue.summary`, sets `this.dataset.formaSurfaceReady = "true"`, and invokes `this.store.refreshEvents()` on refresh.

## Verification
- Run: `pnpm test`
