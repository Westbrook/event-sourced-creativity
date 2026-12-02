# Engineering Application

## Overview
Engineering diagnostics application entry and role dashboard displaying redacted operational views (`health`, `events`, `sync`, `jobs`) and capability-gated output schema preflight inspection.

## Interface
- `[entry.ts:loadEngineeringRoute]` Exported async route loader `(path: string) => Promise<unknown>` ignoring `path` and dynamically importing `./diagnostics`.
- `[entry.ts:FormaEngineeringApplication]` Exported `FormaPresentationalElement` subclass registered as `<forma-engineering-application>` rendering `<forma-engineering-diagnostics .view=${view}>`.
- `[diagnostics.ts:FormaEngineeringDiagnostics]` Exported `FormaRoleDashboard` subclass registered as `<forma-engineering-diagnostics>` with reactive property `view: "health" | "events" | "sync" | "jobs"` (default `"health"`) rendering the dashboard and, on `"health"` when authorized, schema preflight inspection controls.

## Invariants
- `[entry.ts:FormaEngineeringApplication.render]` Derives `view` from `location.pathname` in order: `endsWith("/sync")` -> `"sync"`, `includes("events")` -> `"events"`, `endsWith("/jobs")` -> `"jobs"`, else `"health"`.
- `[diagnostics.ts:FormaEngineeringDiagnostics.endpoint]` Initializes `endpoint` to `/api/portfolio/engineering/{sync|events|jobs|health}` using the same pathname precedence as `entry.ts`.
- `[diagnostics.ts:FormaEngineeringDiagnostics.#canInspectSchema]` Authorizes schema preflight only when `reportReadOutcome !== "denied"`, `platformSession.get()?.audience === "engineering"`, and `session.capabilities` includes both `"platform.identity.manage"` and `"engineering.diagnostics.read"`.
- `[diagnostics.ts:FormaEngineeringDiagnostics.#inspectSchema]` Rejects overlapping calls while `#schemaPending` is `true`; snapshots `#schemaRevision`, `platformSession.get()`, and `location.pathname + location.search` to drop stale results if disconnected, revision/session/route changed, or authorization revoked; requires `response.ok`, `body.contract === "forma.output-schema-preflight.v1"`, and `body.complete === true`, otherwise sets `#schemaIssue = "unavailable"`.
- `[diagnostics.ts:FormaEngineeringDiagnostics.#retireSchema]` Increments `#schemaRevision` and clears `#schema`, `#schemaIssue`, and `#schemaPending` on session change, `reportDenied()`, view change, and `disconnectedCallback()`.
- `[diagnostics.ts:FormaEngineeringDiagnostics.willUpdate]` On `view` property change, retires schema state, updates `endpoint` to `/api/portfolio/engineering/${this.view}`, clears `report = null`, and calls `refresh()` only when `endpoint` changed and `this.hasUpdated` is `true`.
- `[entry.ts:customElements.define]` Guards registration with `!customElements.get("forma-engineering-application")`.
- `[diagnostics.ts:customElements.define]` Guards registration with `!customElements.get("forma-engineering-diagnostics")`.

## Side Effects
- `[entry.ts:customElements.define]` Registers custom element `"forma-engineering-application"` on module evaluation.
- `[entry.ts:loadEngineeringRoute]` Dynamically imports `./diagnostics`.
- `[diagnostics.ts:customElements.define]` Registers custom element `"forma-engineering-diagnostics"` on module evaluation.
- `[diagnostics.ts:FormaEngineeringDiagnostics.connectedCallback]` Subscribes to `platformSession.subscribe(...)` to retire schema state on session changes.
- `[diagnostics.ts:FormaEngineeringDiagnostics.disconnectedCallback]` Unsubscribes from `platformSession` and retires schema state.
- `[diagnostics.ts:FormaEngineeringDiagnostics.#inspectSchema]` Performs `fetch("/api/portfolio/engineering/schema-preflight", { credentials: "same-origin", cache: "no-store" })` and calls `this.requestUpdate()`.
- `[diagnostics.ts:FormaEngineeringDiagnostics.willUpdate]` Invokes `this.refresh()` when `view` changes to a new endpoint after initial update.

## Verification
- Run: `pnpm test`
