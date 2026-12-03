# Guarded Action Recommendation Engine (`src/still/engine/`)

*   **Author:** Westbrook Johnson
*   **Status:** Proposed
*   **Date:** 2026-12-03

--------------------------------------------------------------------------------

## Overview

This design specifies an internal, pure TypeScript recommendation engine (`src/still/engine/`) that extracts the domain-agnostic action-recommendation, context-budgeting, and async-execution primitives actively used by Forma's Still application (`src/still/`).

*Forma* is an event-sourced creative platform; *Still* is its minimal creative workspace application that recommends toolbar and palette actions using local policy rules plus *Jev* (a calibrated probability-distribution scorer). Still's current policy version is `still-26`.

Instead of publishing a standalone npm package ahead of a second product or encoding speculative cross-domain APIs with zero production callers, this work executes in two phases inside the existing repository:

1.  **Phase 0 (Targeted Still Fixes):** Fix verified runtime defects in place — single-flight cache bypass and caller-abort coupling (`src/still/decision-cache.ts`, `worker/still-api.ts`, `src/still/app.ts`), missing `make <= 1` guard in `src/still/assessments.ts:71`, missing `actionContextKey` in the server isolate memory cache key (`worker/still-api.ts:126`), and avoidable second-pass Jev calls during Pass 1 outages (`worker/still-api.ts:158-162`).
2.  **Phase 1 (Still-Exercised Internal Engine):** Isolate every live domain-agnostic recommendation control Still actually executes across three pure TypeScript modules (`core.ts`, `context.ts`, `async.ts`, plus barrel `index.ts`) under `src/still/engine/`. Enforced ESLint rules isolate the engine from Forma domain modules, DOM/Node globals, and ambient clocks. Still delegates its distribution validation, emphasis/abstention rules, coherence invalidation, slot and width fitting, O(N) context budget trimming, diversity retrieval, execution budgeting, abort-isolated single-flight caching, and allowlist PII-free server telemetry to `src/still/engine/`, while keeping its wire contracts, D1 cache version, and tests intact.

Once proven under Still's live workload, `src/still/engine/` gives a future second product (Phase 2, such as a standalone structured prompt editor) a production-exercised core to copy or locally link before deciding whether to add cross-domain session/scorer APIs or publish a standalone package (Phase 3).

## The Problem

Still already enforces strict safety invariants for high-consequence, human-in-the-loop toolbars: excluding unsafe generation retries at eligibility time, refusing primary emphasis when locked constraints are omitted or shortened, invalidating stale first-pass nominations after later enrichment passes arrive, and separating deterministic fallbacks from bounded async scoring.

Today, however, four verified engineering defects and boundary gaps affect Still and block reuse of those controls:

1.  **Duplicated slot-quota loops and `import type` back-edges:** Three modules (`src/still/decisions.ts:388-395`, `src/still/local-policy.ts:91-96`, `src/still/next-best.ts:59-65`) duplicate the 4-slot / `make <= 1` / `group <= 2` greedy selection loop, and `src/still/assessments.ts:71` omits a `make <= 1` check when inserting into a menu shorter than 4 actions. Six Still modules (`assessments.ts`, `decision-answer.ts`, `idea-actions.ts`, `local-policy.ts`, `next-best.ts`, `presentation.ts`) hold `import type` back-edges into `src/still/decisions.ts`.
2.  **O(N²) context trimming and `O(K · N log N)` retrieval sorting:** `buildDecisionState` (`src/still/decisions.ts:480-523`) calls `decisionEvidenceCoverage()`, `JSON.stringify()`, and `TextEncoder` inside sequential `while (byteSize() > 20_000)` loops. `selectDecisionEvidence` (`src/still/decision-retrieval.ts:42-44`) re-sorts the remaining candidate array on every greedy pick.
3.  **Single-flight cache bypass/abort race, incomplete isolate cache key, and outage amplification:** `DecisionMemo.run()` (`src/still/decision-cache.ts:26-45`) lets a `bypass: true` caller join an in-flight non-bypass `pending` promise, lacks write-back fencing against superseded loads, and does not isolate caller abort signals. In callers, `worker/still-api.ts:34,240` builds `DecisionBudget` from the first caller's `request.signal` outside `decisionCache(env).run()` and `src/still/app.ts:202` closes over the caller's `signal`, so one caller aborting cancels coalesced waiters. Separately, the isolate memory key at `worker/still-api.ts:125-127` omits `actionContextKey` (which encodes `actionContext.enabled`, active goals, and observations), and `fallbackWithIdeas()` (`worker/still-api.ts:158-162`) still invokes Pass 3 (`assessIdeas`) even when Pass 1 already failed with `busy`, `unavailable`, or `latency_budget`.
4.  **Limited non-developer triage, out-of-band diagnostic recomputation, and domain coupling:** `worker/still-api.ts:147` builds diagnostics only when `developer === true`; `src/still/diagnostics.ts:28-31` recomputes eligibility and action evaluation instead of accepting precomputed server results; and cache/storage/pass `catch` blocks (`worker/still-decision-store.ts:15,25`, `worker/still-api.ts:156,184,271`, `worker/still-idea-assessment.ts:69,91,104,106`) discard failure categories without structured logging. Meanwhile, emphasis, abstention, slot fitting, and budget controls cannot be exercised or reused in isolation from Still's `CreativeProjection`, `CreativeEvent[]`, and server wrappers.

## Goals

*   **G1 — Fix all verified Still defects without behavioral regression:** Resolve the single-flight bypass/abort race at both cache and caller boundaries, add `actionContextKey` to the isolate memory key, skip Pass 3 during Pass 1 outages, add the defensive `make <= 1` guard in `assessments.ts:71`, replace O(N²) context trimming with O(N) incremental byte tracking, and unify the three duplicated greedy slot loops while maintaining exact parity across all three SHA-256-frozen `still-26` fixtures (`<= 20 KB`) plus `> 20 KB` and Pass 2/3 regression tests.
*   **G2 — Enforce a strict, Still-exercised zero-import engine boundary:** Extract Still's live recommendation controls into three pure TypeScript modules (`src/still/engine/core.ts`, `context.ts`, `async.ts`, plus barrel `index.ts`) where every export is called by Still in production. Enforce the boundary via scoped ESLint rules (explicit minimal WinterCG global allowlist, restricted imports, blocked `Date.now`) and a `node:test` boundary suite, with zero `pnpm-workspace.yaml` changes.
*   **G3 — Centralize Still's live safety, abstention, emphasis, and coherence rules inside the engine:** Keep distribution verification, evidence-threshold and page-policy emphasis (`PRIMARY_POLICY`, `NEXT_BEST_POLICY`, constraint-incomplete blocking, `secondaryOnly` restrictions, overriding vs. yielding page defaults), coherence invalidation, greedy slot fitting, and width-probe fitting in `src/still/engine/core.ts`, while keeping hard eligibility lockouts (such as `provider_submission_uncertain`) in eligibility filtering.
*   **G4 — Make production fallback triage observable without altering wire contracts:** Emit one allowlist, PII-free structured server log line per `/api/still/decision` completion (for both `developer === false` and `developer === true`) with categorized adapter errors, pass timings, cache status, and abstention/degraded reasons. Feed precomputed eligibility and evaluation results into `DecisionDiagnostics` v1 (`Decision Lab`) without changing `DecisionResponse` v1.
*   **G5 — Preserve Still's wire, cache, motion, and test contracts:** Maintain `DecisionResponse` v1, D1 `still_decision_cache` `version: 3` compatibility (zero cold-cache cutover), `Decision Lab` v1 captures, `ToolbarMotion` focus/inert behavior, AST-extracted `StillApp` test bindings, and `still-decision-quality` source provenance checks.

## Non-Goals

*   **NG1 — Standalone npm publication or monorepo workspace rewiring:** No separate repository, npm release, or `pnpm-workspace.yaml` migration during Phases 0–1.
*   **NG2 — Migrating `src/model/workspace-intelligence.ts`:** Forma's workspace obligation resolver (which holds the bulk of its logic in Forma domain rules and post-selection `retainCreativePreparation` checks) remains untouched.
*   **NG3 — Modifying Still's D1 action-outcome schema or ledger (`worker/still-action-outcomes*.ts`):** Action-outcome persistence and consent-preference storage remain server-side in Forma unchanged.
*   **NG4 — Extracting Forma's event-sourced data model:** Append-only event streams (`src/model/events.ts`, `db/schema.ts`, `operationJournal`) are deferred to a separate brainstorm and design.
*   **NG5 — Replacing domain eligibility rules, `ToolbarMotion`, or `DecisionDiagnostics` v1:** Still's 38-action catalog and authorization eligibility checks (`evaluateEligibility`), DOM motion coordination (`src/still/motion/coordinator.ts`), and `Decision Lab` v1 formatting remain owned by Still.
*   **NG6 — Open-ended runtime plugin or middleware registries:** Pipeline stage ordering and fail-closed invariants remain fixed in code, not dynamically reordered by plugins.
*   **NG7 — Unexercised Phase 2 cross-domain APIs:** APIs with zero Still callers — single-call `recommend()`, uncalibrated LLM JSON (`heuristic`) scorer tier, `VerifiedConstraint` status facts, `createDecisionSession()`, `immutable-primary + secondary-slot` commit mode, `settleMs` debouncing, hierarchical `RequestGuard`, generic `Scorer`/`Enricher`/`CacheAdapter` interfaces, and standalone `eval.ts` helpers — are explicitly deferred to `## Future Improvements` until a second product supplies concrete constraints.

## Resolved Architectural Decisions

*   **D1 — Context Budgeting Preserves Still's 17-Section Structure and D1 Cache Version (`version: 3`):** Replacing `buildDecisionState` with a flat 3-band pre-capped packer was rejected because Still's serialized `evidenceCoverage` manifest alone measures ~3,100 bytes on a minimal 1-block document, field-level shortening of a locked constraint must set `constraintsComplete = false` even when zero items are omitted (`tests/still-decision-evidence.test.mjs:30-57`), and changing the wire shape would force a cold-cache D1 version bump. Instead, `src/still/engine/context.ts` provides `computeEvidenceCoverage()` and an O(N) incremental-byte `trimToBudget()` helper that preserves Still's exact 17 coverage sections, trim order, `< 20 KB` text retention, and D1 `version: 3` cache keys.
*   **D2 — Isolate Memory Cache Binding for Active Observations (`retainedActionContext`):** Requests with active goals or semantic observations (`retainedActionContext === true`) remain excluded from browser memory caches and D1 `still_decision_cache`. Server isolate memory caching continues to serve short-TTL reuse, with `actionContextKey` (already computed at `worker/still-api.ts:80`, covering `actionContext.enabled`, active goals, and observations) added to the isolate cache key at `worker/still-api.ts:126` alongside `session` (which already contains `permissionEpoch` and `policy.accepted`), and `contextStillCurrent()` continuing to verify freshness before returning.
*   **D3 — Server Telemetry Separated From `DecisionDiagnostics` v1:** Always-on PII-free `DecisionTrace` is emitted strictly to structured server logs in `worker/still-api.ts` and is never attached to `DecisionResponse` v1 (avoiding wire bloat and avoiding collision with `ReceivedDecision.trace?: DecisionDiagnostics` at `src/still/diagnostics.ts:62`). `DecisionDiagnostics` v1 retains all fields required by `Decision Lab` and client `localDiagnostics()` (`src/still/app.ts:531`), accepting optional precomputed `eligibility` and `evaluation` from `worker/still-api.ts` to eliminate out-of-band recomputation.

## Critical User Journeys (CUJs)

### CUJ 1: Still Creator Navigates a Document With Locked Constraints and Uncertain Generation State

*   **Given:** A Still user opens a document with locked constraints exceeding 20 KB total context where an earlier image generation job has `failureCode === 'provider_submission_uncertain'` (or another generation state setting `mayDuplicateCharge === true`), with `ToolbarMotion` coordinating dock reveal and `developer === false`.
*   **When:** The client requests toolbar recommendations from `/api/still/decision` (checking browser `MemoryCache`, then calling the Worker which invokes `src/still/engine/` via Still's adapter layer).
*   **Then:**
    *   `evaluateEligibility()` (`src/still/decisions.ts:73`) excludes `generate-again` from eligible candidates whenever `failureCode === 'provider_submission_uncertain'`, `outcomeKind === 'unknown-submission'`, `needsAcknowledgement`, or `!canStartNew` — preserving the hard eligibility lockout so an uncertain attempt never produces a duplicate paid-generation button.
    *   For eligible actions that remain restricted (such as `refresh-generation`, or `'generate-again'`, `'create'`, and format actions when `mayDuplicateCharge === true`), `engine/core.ts` enforces `secondaryOnly` emphasis so they never receive `primary` emphasis.
    *   `engine/context.ts:trimToBudget()` and `computeEvidenceCoverage()` trim Still's 17 evidence sections in O(N) incremental byte passes, never silently exceed 20 KB, and set `constraintsComplete = false` whenever any locked constraint is omitted *or* text-shortened — causing `engine/core.ts` to withhold primary emphasis from constraint-sensitive actions (`make` group, `compose`, `split-context`, `use-in`) and invalidate constrained `next_best_action` nominations via `resolveCoherence()`.
    *   `engine/core.ts:fitSlots()` applies Still's 4-slot / `make <= 1` / `group <= 2` quotas from one shared implementation across local fallback, scored ranking, and `nextBestOrder`, while `assessments.ts:refineMenu()` preserves order and `replacedId` diagnostics with a `make <= 1` guard on insertion.
    *   `app.ts` (`toolbarDecisionSettled`) and `ToolbarMotion` hold interactive reveal until the `complete` response arrives (or timeout falls back), and the Worker writes one allowlist PII-free structured log entry via `buildDecisionTrace()` even when `developer === false`.

### CUJ 2: Engineer Exercises and Reuses `src/still/engine/` in Isolation

*   **Given:** A developer tests recommendation invariants in `node:test` or evaluates copying `src/still/engine/` into a second TypeScript project with zero Forma, Lit, Worker, or DOM dependencies.
*   **When:** They import `src/still/engine/core.ts`, `context.ts`, and `async.ts` (or `index.ts`) directly with plain JavaScript objects, an injected clock `now`, and synthetic `AbortController` instances.
*   **Then:**
    *   ESLint and static boundary tests reject any import outside `src/still/engine/` or any undeclared browser/Node global (`window`, `document`, `fetch`, `process`, `Buffer`, `crypto`, `Date.now`).
    *   Distribution verification, emphasis/abstention evaluation, coherence invalidation, slot/width fitting, O(N) budget trimming, coverage accounting, diversity retrieval, and abort-isolated single-flight caching all run deterministically without constructing `CreativeProjection`, `CreativeEvent[]`, or Jev HTTP payloads.
    *   Single-flight tests verify that `bypass: true` starts fresh work without joining a stale pending load, superseded older loads cannot overwrite newer bypass entries, and one waiter aborting never cancels another coalesced waiter.

### CUJ 3: Still Maintainer Verifies Policy or Engine Changes Offline

*   **Given:** A maintainer edits `src/still/engine/` or Still's adapter layer.
*   **When:** They run static checks (`pnpm typecheck`, `pnpm lint`), review `tests/validation-registry.json`, run the registered `source` and `runtime` test suites, run all three frozen `still-26` fixture matrices (`v1`, `v2`, `holdout-v2` across all three ablations), and run `pnpm test:still-toolbar` plus `pnpm build`.
*   **Then:**
    *   All three frozen `still-26` fixtures produce identical `cases` and `summaries` across `local`, `scored`, and `next-best` policies and `full`, `without-next-best`, and `without-support` ablations.
    *   `tests/still-decision-quality.test.mjs` confirms `src/still/decision-coherence.ts` and the transitive `src/still/engine/*.ts` closure are recorded in the SHA-256 provenance receipt.
    *   AST-extracted `StillApp` suites (`tests/still-density.test.mjs`, `tests/still-generation-decision.test.mjs`), evidence suites (`tests/still-decision-evidence.test.mjs`), onboarding suites, and the synthetic toolbar browser suite pass without relaxing assertions.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### 1. Acyclic Module Boundary (`src/still/engine/` + `src/still/decision-types.ts`)

All Still-exercised generic recommendation controls live under `src/still/engine/` across three pure TypeScript modules (`core.ts`, `context.ts`, `async.ts`) plus a thin barrel `index.ts`. Still domain modules import downward into `src/still/engine/` and into a Still-local leaf types file (`src/still/decision-types.ts`), eliminating all six `import type` back-edges into `src/still/decisions.ts`.

```text
    ┌────────────────────────────────────────────────────────────────────┐
    │  Still Adapter & Runtime Layer (src/still/* & worker/still-*.ts)   │
    │  - decisions.ts (38 ACTIONS, evaluateEligibility, questionsFor)    │
    │  - decision-types.ts (leaf Still types: Position, Action, Answer)  │
    │  - Thin wrappers preserving Still exports & AST-test bindings:     │
    │    presentation.ts, next-best.ts, local-policy.ts, toolbar-fit.ts, │
    │    decision-{answer,budget,cache,coherence,evidence,retrieval}.ts  │
    │  - diagnostics.ts (DecisionDiagnostics v1), assessments.ts         │
    │  - worker/still-{api,decision-store,idea-assessment,onboarding}.ts │
    │  - app.ts (toolbarDecisionSettled) + ToolbarMotion                 │
    └───────┬──────────────────────────┬─────────────────────────┬───────┘
            │                          │                         │
   =========╪==========================╪=========================╪=========
    STRICT ENGINE BOUNDARY (ESLint minimal WinterCG globals + import rules)
   =========╪==========================╪=========================╪=========
            │                          │                         │
            ▼                          ▼                         ▼
    ┌───────────────────┐    ┌───────────────────┐    ┌──────────────────┐
    │ engine/context.ts │    │  engine/async.ts  │    │  engine/core.ts  │
    │ computeEvidence-  │    │ ExecutionBudget,  │    │ inspectDist(),   │
    │ Coverage(),       │    │ MemoryCache<T>,   │    │ evaluateEmphasis │
    │ trimToBudget(),   │    │ stableKey(),      │    │ evaluateNextBest │
    │ selectByDiversity │    │ sanitizeUsage(),  │    │ presentSurface() │
    │                   │    │ AdapterErrorCat.  │    │ resolveCoherence │
    └─────────┬─────────┘    └─────────┬─────────┘    │ fitSlots()       │
              │ (optional types only)  │ (optional)   │ fitWidthSlots()  │
              └────────────────────────┴─────────────▶│ buildDecision-   │
                                                      │ Trace()          │
                                                      └──────────────────┘
                                                       (zero imports)
```

*   **Explicit Runtime Environment Contract:** Code under `src/still/engine/` references only standard ECMAScript plus four WinterCG primitives (`AbortController`, `AbortSignal`, `TextEncoder`, `structuredClone`). Ambient browser/Node/serviceworker globals (`window`, `document`, `fetch`, `localStorage`, `process`, `Buffer`, `crypto`, `caches`, `indexedDB`, `setTimeout`, `globalThis`) and `Date.now` are forbidden inside `src/still/engine/`; callers inject `now: () => number` and `traceId: string`.

### 2. Module Responsibilities

#### A. `src/still/engine/core.ts` (Zero Imports)

*   **Distribution Verification (`inspectDistribution`, `inspectScoreDistribution`):** Validates `'score'` (`0..maxScore`), `'choice'`, and `'noul'` answers against expected-value, sum, and mode-consistency tolerances without normalizing malformed distributions. Placing this verifier in `core.ts` ensures emphasis and next-best evaluation never depend upward on `async.ts`.
*   **Evidence & Surface Emphasis (`evaluateEmphasis`, `evaluateNextBest`, `presentSurface`):** Encodes Still's complete live abstention and highlighting contract:
    *   Requires every visible choice to hold usable score and confidence before promoting a model primary.
    *   Enforces configurable score, confidence, margin/gap, and `usefulProbability` thresholds (Still defaults: `PRIMARY_POLICY` and `NEXT_BEST_POLICY`).
    *   Validates `next_best_action` choice distributions, candidate eligibility, `secondaryOnly` restrictions, `primaryEligible !== false`, and usefulness support.
    *   Applies surface policy precedence: `more` suppresses primary emphasis; restricted or `primaryEligible === false` actions stay `secondary`; overriding page defaults (such as Still's empty-project `new-document`) outrank model primaries; accepted `nextBest` nominees outrank ordinary model primaries; yielding page defaults (such as Still's `new-project` on the projects view) apply only when no model primary exists.
    *   Hard eligibility lockouts (such as `provider_submission_uncertain` in `src/still/decisions.ts:73`) remain upstream in eligibility filtering so blocked actions never enter `presentSurface()`.
*   **Coherence Invalidation (`resolveCoherence`):** Invalidates first-pass nominations when later enrichment evidence arrives, required constraints are incomplete, or the nominated ID is excluded from the final selected menu. Returns the exact input object reference when unchanged.
*   **Unified Slot & Width Fitting (`fitSlots`, `fitWidthSlots`):**
    *   `fitSlots()` replaces the three duplicated greedy 4-slot / `make <= 1` / `group <= 2` loops (`decisions.ts:388-395`, `local-policy.ts:91-96`, `next-best.ts:59-65`) and supports an optional reserved slot (generalizing `withDocumentReturn` at index 1 for group-less or grouped items) plus caller-supplied limit-reason labels.
    *   `fitWidthSlots()` generalizes `src/still/toolbar-fit.ts` with configurable growth and shrink hysteresis slack.
*   **PII-Free Trace Builder (`buildDecisionTrace`):** Constructs an allowlist-only `DecisionTrace` (injected `traceId`, optional `decisionId`, `policyVersion`, `source`, `abstainReason`, `degradedReason`, `cacheLayer`, `cacheStatus`, `passTimings`, `errorCategories`, `selectedIds`, `constraintsComplete`, `budgetExceeded`). Never copies authored text, URLs, credentials, or raw actor PII.

#### B. `src/still/engine/context.ts`

*   **Field-Aware Evidence Coverage (`computeEvidenceCoverage`, `evidenceSection`, `evidenceRows`):** Computes per-section `available`, `included`, `omitted`, 4-state `status` (`'complete' | 'partial' | 'unavailable' | 'upstream-bounded'`), and per-field character/truncation/omission counts. Sets `constraintsComplete` to `true` only when every required constraint section has `status === 'complete'`, ensuring text truncation on a locked constraint triggers abstention even with zero omitted records.
*   **Single-Pass O(N) Budget Trimming (`trimToBudget`):** Replaces `buildDecisionState`'s repeated full-tree `JSON.stringify` + `TextEncoder` + coverage recomputation loops with incremental UTF-8 byte tracking over Still's ordered collection-removal and field-shortening schedule. Runs `computeEvidenceCoverage()` once after trimming and performs one final exact UTF-8 serialization check to set `budgetExceeded`. Preserves Still's 17 coverage sections, `< 20 KB` full-text limits, and D1 `version: 3` payload compatibility.
*   **Diversity Retrieval (`selectByDiversity`):** Generalizes `src/still/decision-retrieval.ts` over caller-defined weighted facets and replaces the inner repeated `remaining.sort()` with an identical-comparator `O(K · N)` single-pass max-scan. Keeps Still's existing Unicode word tokenization and English stopword list intact so `tests/still-decision-retrieval.test.mjs` and `worker/still-idea-assessment.ts` (`ideas-3`) cache keys do not shift.

#### C. `src/still/engine/async.ts`

*   **Execution Budget & Provider Accounting (`ExecutionBudget`, `sanitizeUsage`, `summarizeProviderPasses`):** Shared deadline and `AbortSignal` composition with an injected `now` clock, plus bounded numeric usage sanitization and per-pass summary aggregation.
*   **Abort-Isolated Single-Flight `MemoryCache<T>` & `stableKey`:** Replaces `DecisionMemo` internals while keeping `peek()`, `run()`, `clearPending()`, `clear()`, and 0-arg loader compatibility (`worker/still-onboarding.ts`, `src/still/onboarding-client.ts`):
    *   `bypass: true` removes any cached entry, increments a per-key monotonic sequence number, and launches a fresh load instead of joining an existing non-bypass `pending` promise. Superseded older loads cannot overwrite newer cached entries.
    *   `run(key, load, options)` passes an internal refcounted detached `AbortSignal` to `load(upstreamSignal)`. Individual waiters pass their own `signal`; if one waiter aborts, only that waiter rejects while the shared upstream load continues for remaining waiters, aborting upstream only when the waiter refcount drops to zero (or on `clear()` / `clearPending()`).
    *   Emits cache lifecycle events (`hit`, `miss`, `shared`, `bypass`, `evict`, `skip-oversize`, `pending-saturated`) to an optional callback.
*   **Categorized Adapter Errors (`AdapterErrorCategory`):** Shared union (`'timeout' | 'aborted' | 'rate-limited' | 'invalid-schema' | 'storage-error' | 'transport-error'`) reported to observers at worker and storage `catch` boundaries without altering wire fallback strings.

### 3. Still Server & Client Data Flow (Phase 1 Integration)

```text
Browser (src/still/app.ts)                           Worker (worker/still-api.ts)
──────────────────────────                           ────────────────────────────
1. Check browser MemoryCache (decisionMemory)
   (bypass skips pending; refcounted abort signal)
2. Hold reveal via toolbarDecisionSettled +
   ToolbarMotion while request is pending
3. POST /api/still/decision ───────────────────────▶ 4. Auth, consent, session, job evidence,
   (Accept: application/x-ndjson)                       readStillHistory + readStillActionContext
                                                        (computes actionContextKey)
                                                     5. If revision && !retainedActionContext && !bypass:
                                                        check D1 v3 cache (readStoredDecision)
                                                     6. loadPrivateContent + buildDecisionState
                                                        (engine/context.ts: trimToBudget O(N) +
                                                         computeEvidenceCoverage once)
                                                     7. Isolate MemoryCache.run(key, load, {bypass,signal})
                                                        (key includes full state + actionContextKey)
                                                        Inside load(upstreamSignal):
                                                        a. Create ExecutionBudget on upstreamSignal
                                                        b. Pass 1 Jev call -> inspectDistribution()
                                                           (skip Pass 3 on busy/unavailable/latency_budget)
                                                        c. Server fitSlots() + evaluateEmphasis()
                                                        d. Stream 'initial' NDJSON frame (if Pass 2/3 pending)
                                                        e. Pass 2 connections (refineMenu) & Pass 3 ideas
                                                        f. resolveCoherence() + optional precomputed
                                                           DecisionDiagnostics v1 (only if developer===true)
                                                     8. Write D1 v3 cache (if reusable & !retainedActionContext)
                                                     9. Create decision receipt (decisionId) & re-check
                                                        contextStillCurrent()
                                                    10. Emit allowlist structured log via buildDecisionTrace()
                                                        (always on, developer===false and developer===true)
11. Receive 'initial' / 'complete' ◀───────────────     Stream 'complete' (DecisionResponse v1 unchanged)
12. Check responseDisposition() & head/scope
13. Present dock via presentToolbar() / withDocumentReturn() /
    fitToolbarLimit() (wrappers delegating to engine/core.ts);
    ToolbarMotion commits interactive DOM
```

*   **Diagnostics Without Drift:** `src/still/diagnostics.ts:decisionDiagnostics()` keeps its exact v1 schema (supporting `Decision Lab`, detached/remote consoles, and client `app.ts:531` `localDiagnostics()`). `worker/still-api.ts:147` passes precomputed `eligibility` and `evaluation` into `decisionDiagnostics()` when `developer === true` so diagnostics no longer recompute eligibility or ranking out of band.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Fix Still Bugs Inline Without Creating `src/still/engine/`

*   **Pros:** Smallest diff (~80–150 lines) and no new ESLint rules or module files.
*   **Cons:** Leaves emphasis, abstention, coherence, slot fitting, context budgeting, and single-flight caching dispersed across Still modules with no enforced import/global boundary. A second product would still have to untangle Still-local helpers before reusing them.
*   **Trade-Off Rationale:** Extracting only the controls Still actually executes into three pure modules under `src/still/engine/` establishes an enforceable reuse boundary now without adding dead cross-domain code.

### Alternative B: Publish a Standalone Versioned npm Package Immediately

*   **Pros:** Enforces an external package boundary from the start.
*   **Cons:** Still is currently the only live consumer. Publishing before a second product exercises the API introduces semver lockstep churn and release maintenance before real external constraints are observed.
*   **Trade-Off Rationale:** Keeping `src/still/engine/` internal during Phase 1 and validating it via copy/local link in Phase 2 avoids premature packaging overhead while preserving a zero-import boundary.

### Alternative C: Build a Multi-Package Workspace (`packages/nba/`) Including `src/model/workspace-intelligence.ts`

*   **Pros:** Would place Still and workspace obligation resolution in one workspace package.
*   **Cons:** Requires rewiring `pnpm-workspace.yaml`, TypeScript configs, Vite, and `scripts/validation.mjs` in a single-package repository, and conflates Forma's domain-specific obligation resolver (`workspace-intelligence.ts`) and 496-line D1 SQL outcome ledger (`worker/still-action-outcomes*.ts`) with pure recommendation controls.
*   **Trade-Off Rationale:** Both `workspace-intelligence.ts` and `worker/still-action-outcomes*.ts` stay in their existing domain owners.

### Alternative D: Include Phase 2 Cross-Domain APIs (`createDecisionSession`, `heuristic` Tier, `VerifiedConstraint`, `eval.ts`) in Phase 1

*   **Pros:** Exposes a wider surface for hypothetical non-Still tools immediately.
*   **Cons:** Roughly half the module surface has zero callers in Forma, freezing unexercised contracts (`recommend()`, `settleMs`, `immutable-primary + secondary-slot`, `VerifiedConstraint`, standalone test helpers) that Still never validates in production.
*   **Trade-Off Rationale:** Scoping Phase 1 strictly to Still-exercised controls keeps every exported symbol backed by live production usage and tests; Phase 2 adds session/scorer extensions only when a real second product requires them.

### Alternative E: Open-Ended Runtime Plugin / Middleware Registry

*   **Pros:** Lets callers inject custom hooks between arbitrary stages.
*   **Cons:** Middleware ordering mistakes can silently bypass eligibility lockouts, cache across authorization scopes, or override fail-closed abstention on constrained or restricted actions.
*   **Trade-Off Rationale:** Fixed-order pure functions across three composable modules (`core.ts`, `context.ts`, `async.ts`) preserve piecemeal adoption while keeping safety ordering immutable.

### Alternative F: Replace `buildDecisionState` With a Flat 3-Band Pre-Capped `packContext()`

*   **Pros:** Replaces Still's 17-section trimming schedule with a generic 3-band (`pinned`, `ranked`, `background`) model.
*   **Cons:** Measured `state.evidenceCoverage` alone serializes to ~3,100 bytes on a minimal 1-block document (exceeding a fixed 1,200-byte reserve and causing false `context_budget` fallbacks), pre-capping locked constraints without field-level truncation tracking breaks `tests/still-decision-evidence.test.mjs:30-57` (which requires `constraintsComplete === false` on 810→400-character shortening even with zero omitted records), drops `< 20 KB` full-text retention (`1,400` / `3,000` chars) and 4–7 of Still's 17 coverage sections, and forces a D1 `v3 -> v4` cold-cache cutover.
*   **Trade-Off Rationale:** Keeping Still's 17-section structure and moving O(N) incremental byte tracking + coverage calculation into `engine/context.ts` solves the O(N²) CPU problem inside the engine with zero test breakage and zero D1 cache cutover.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Privacy:**
    *   Authorization, consent, history reads, and `evaluateEligibility()` always execute uncached before any cache lookup.
    *   `DecisionTrace` structured logs use a strict allowlist (IDs, counts, timings, reason codes, error categories only); authored text, URLs, raw actor PII, and provider headers are excluded by construction.
    *   Active-observation requests (`retainedActionContext === true`) remain excluded from browser memory and D1 `still_decision_cache`; isolate memory keys include `actionContextKey` alongside `session` and `user`.
*   **Performance:**
    *   Replacing `buildDecisionState`'s repeated full-state `JSON.stringify` + `TextEncoder` + `decisionEvidenceCoverage()` loops with O(N) incremental byte tracking plus one coverage pass and one final verification check eliminates quadratic CPU growth on large documents.
    *   Upgrading `selectDecisionEvidence`'s inner loop from repeated sorting to an identical-comparator `O(K · N)` max-scan removes super-linear overhead on large catalogs without changing ranking order.
    *   Skipping Pass 3 (`finishIdeas()`) in `fallbackWithIdeas()` when Pass 1 fails with `busy`, `unavailable`, or `latency_budget` avoids duplicate latency and upstream pressure during provider outages.
*   **Rollout & Rollback:**
    *   Phase 0 (isolated bug fixes) can land independently before Phase 1.
    *   D1 `still_decision_cache` `durableKey` remains at `version: 3` and `DecisionResponse` wire shape remains v1, allowing rollback without cache invalidation storms or deserialization failures (`worker/still-decision-store.ts:11-15` falls back to a cache miss on unrecognized rows).
    *   No D1 schema migrations and no `pnpm-workspace.yaml` edits are required.

## Risks & Mitigations

*   **Multi-isolate opt-out stale window:** Active-observation requests are uncached in D1 and browser memory, so a preference toggle on Isolate B cannot directly clear Isolate A's memory cache. *Mitigation:* Including `actionContextKey` in Isolate A's memory key prevents cross-state hits whenever `readActionContext()` reflects the update, and `contextStillCurrent()` re-checks D1 before returning cached isolate responses.
*   **`MemoryCache` saturation limits (64 pending / 8 MB cap):** High concurrent burst traffic on one isolate can saturate pending tracking or exceed the byte cap, bypassing deduplication or caching. *Mitigation:* Bounded limits protect Worker memory from unbounded growth, and `MemoryCache`'s `onEvent` callback emits `'pending-saturated'`, `'skip-oversize'`, and `'evict'` counts into structured server telemetry so saturation is immediately visible.
*   **Incremental UTF-8 byte-tracking drift in `trimToBudget()`:** Subtracting per-item/per-field byte deltas could diverge slightly from the final JSON length once `computeEvidenceCoverage()` populates omitted counts (for example, multi-digit counter expansion or JSON escaping). *Mitigation:* `trimToBudget()` performs one exact `TextEncoder().encode(JSON.stringify(state)).byteLength` verification after coverage computation, runs one bounded corrective trim pass if needed, and sets `budgetExceeded` from the exact final measurement.
*   **AST-extracted `StillApp` test fragility:** `tests/still-density.test.mjs:5-7` and `tests/still-generation-decision.test.mjs:70-93` compile `StillApp.renderDock()` and `decide()` via `new Function(...)` binding `presentToolbar`, `presentActions`, and `withDocumentReturn`. *Mitigation:* `src/still/app.ts` continues calling those exact Still wrapper names (which delegate internally to `src/still/engine/core.ts`), keeping all AST-extracted bindings intact.
*   **`Decision Lab` v1 and `ReceivedDecision.trace` compatibility:** Adding a server `trace` property to `DecisionResponse` would risk colliding with `ReceivedDecision.trace?: DecisionDiagnostics` (`src/still/diagnostics.ts:62`) or breaking saved `Decision Lab` v1 captures. *Mitigation:* `DecisionTrace` is emitted exclusively to server structured logs and never serialized on `DecisionResponse`.

## Additional Resources

*   [Architecture overview](../../ARCHITECTURE.md) — Application boundaries and shared-layer ownership rules.
*   [Validation guide](../validation.md) — Test lane taxonomy, inventory workflow, and build coordination.
*   [Still EGM contract](../../src/still/EGM.md) — Still module interface, invariants, and side-effect boundaries.
*   [ToolbarMotion EGM contract](../../src/still/motion/EGM.md) — Dock reveal rhythm, focus parking, and inert snapshot boundary.
*   [Workspace intelligence](../../src/model/workspace-intelligence.ts) — Forma's deterministic workspace obligation resolver (kept separate).
*   [Still decision API](../../worker/still-api.ts), [decision store](../../worker/still-decision-store.ts), and [idea assessment](../../worker/still-idea-assessment.ts) — Worker orchestration, NDJSON stream, and D1 cache contracts.

## Future Improvements

*   **Phase 2 — Live Validation in a Second Product (App #2):** Copy or locally link `src/still/engine/` into a second application (such as a standalone structured prompt editor) and add cross-domain extensions only where concrete usage proves them: single-call `recommend()`, uncalibrated LLM JSON (`heuristic`) scorer tier, `VerifiedConstraint` status facts, `createDecisionSession()` (`immutable-primary + secondary-slot`, `settleMs` debounce, hierarchical `RequestGuard`), and a reusable test-assertion helper module.
*   **CJK Bigram Retrieval Tokenization:** Add script-aware CJK bigram tokenization to `selectByDiversity()` paired with an explicit `worker/still-idea-assessment.ts` cache version bump (`ideas-3 -> ideas-4`) and updated `tests/still-decision-retrieval.test.mjs` coverage.
*   **Phase 3 — Standalone Package Release:** If shared maintenance across Still and a second product justifies release overhead, promote `src/still/engine/` into a standalone zero-dependency package.
*   **Event-Sourced Data Model Abstraction:** Evaluate abstracting Forma's append-only event stream, fold, and client operation-journal contracts in a separate brainstorm and design.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

Execute in two ordered phases inside the existing repository (zero `pnpm-workspace.yaml` or D1 schema changes):

*   **Phase 0 (Targeted Still Defect Fixes, landable standalone):** Fix `src/still/decision-cache.ts:26-45` (bypass isolation, refcounted detached `AbortSignal`, per-key monotonic sequence write-back guard), wire detached signals in `worker/still-api.ts` and `src/still/app.ts:202`, add `actionContextKey` to the isolate memory cache key at `worker/still-api.ts:126`, skip `finishIdeas()` in `fallbackWithIdeas()` when Pass 1 fails with `'busy' | 'unavailable' | 'latency_budget'`, and add the defensive `make <= 1` guard in `src/still/assessments.ts:71`.
*   **Phase 1 (Still-Exercised `src/still/engine/` Extraction & Wiring):** Create `src/still/engine/{core,context,async,index}.ts`, `src/still/engine/EGM.md`, and `src/still/decision-types.ts`; enforce ESLint boundary rules; delegate Still's pure helper wrappers and policy modules to `src/still/engine/`; pass precomputed `eligibility`/`evaluation` to `decisionDiagnostics()`; emit allowlist PII-free structured telemetry in `worker/still-api.ts`; and add categorized catch observers to `worker/still-decision-store.ts` and `worker/still-idea-assessment.ts`.

### Target Files to Create/Modify

#### 1. `src/still/engine/core.ts` (Create — Phase 1)
*   **Type / Scope:** Pure TypeScript engine leaf module (zero imports).
*   **Exact Exports & Contracts:**
    *   **Distribution verification:**
        *   `ANSWER_TOLERANCE = { distributionSum: 0.02, expectedScore: 0.03, equality: 1e-9 }`
        *   `DistributionQuestion = { type: 'score'; instructions: string; criteria: string[] } | { type: 'choice'; instructions: string; criteria: Record<string, string> } | { type: 'noul'; instructions: string }`
        *   `DistributionAnswer = { type?: string; score?: number; confidence?: number; noul?: number; choice?: string; probabilities?: Record<string, number> }`
        *   `DistributionQuality = 'valid' | 'degraded' | 'unusable'`
        *   `InspectedDistribution = { status: 'Answered' | 'Missing answer' | 'Invalid answer'; quality: DistributionQuality; score?: number; confidence?: number; noul?: number; choice?: string; probabilities?: Record<string, number>; warnings: string[] }`
        *   `inspectDistribution(question: DistributionQuestion, answer?: DistributionAnswer): InspectedDistribution`
        *   `inspectScoreDistribution(answer?: DistributionAnswer, maximum = 3): InspectedDistribution`
    *   **Emphasis & next-best policy:**
        *   `DEFAULT_EMPHASIS_POLICY = { score: 2.4, confidence: 0.7, gap: 0.3, usefulProbability: 0.8 }`
        *   `DEFAULT_NEXT_BEST_POLICY = { confidence: 0.6, probability: 0.5, gap: 0.15, scoreConfidence: 0.55, usefulProbability: 0.7 }`
        *   `EmphasisEvidence = { score?: number; confidence?: number; usefulProbability?: number; quality?: DistributionQuality; primaryEligible?: boolean; primaryBlockedReason?: string }`
        *   `EmphasisDecision = EmphasisEvidence & { variant: 'primary' | 'secondary' | 'ghost'; size: 'small' | 'medium' | 'large'; tier: 'lead' | 'peer' | 'alternative'; reason: string; gap?: number }`
        *   `evaluateEmphasis(ids: readonly string[], evidence?: Record<string, EmphasisEvidence>, policy?: typeof DEFAULT_EMPHASIS_POLICY): Record<string, EmphasisDecision>` (preserves all-visible completeness check, `1e-9` epsilon, and ghost/peer/lead sizing).
        *   `evaluateNextBest(answer: NextBestCandidateAnswer | undefined, eligibleIds: readonly string[], evidence: Record<string, EmphasisEvidence>, enabled: boolean, restricted?: readonly string[], policy?: typeof DEFAULT_NEXT_BEST_POLICY): NextBestEvaluation`
        *   `presentSurface(ids: readonly string[], evidence: Record<string, EmphasisEvidence>, options: SurfacePresentationOptions): Record<string, EmphasisDecision>` supporting `suppressPrimary?: boolean` (`more`), `restrictedIds?: readonly string[]` (`secondaryOnly`), `nextBestId?: string`, `overrideDefaultId?: string` (e.g., empty-project `'new-document'`), `fallbackDefaultId?: string` (e.g., `'new-project'` yielding to model primaries), and optional custom reason formatters preserving exact Still UI strings.
    *   **Coherence invalidation:**
        *   `resolveCoherence<T extends { status: string; choice?: string; reason?: string }>(answer: T | undefined, selectedIds: readonly string[], evidenceChanged?: string): T | undefined` — returns the exact input object reference when unchanged (preserving `tests/still-decision-coherence.test.mjs:12`).
    *   **Slot & width fitting:**
        *   `SlotPolicy = { maxTotal?: number; defaultMaxPerGroup?: number; maxPerGroup?: Record<string, number>; limitReasons?: { maxTotal?: string; perGroup?: Record<string, string>; defaultGroup?: string } }`
        *   `fitSlots<T extends { id: string; group?: string }>(candidates: readonly T[], policy?: SlotPolicy): { selected: T[]; reasons: Record<string, string> }` — enforces quotas in one pass, deduplicating IDs, and returning per-ID rejection reasons (`'Four-action limit'`, `'One creation action limit'`, `'Two actions per group limit'` when configured by Still, preserving `tests/still-diagnostics.test.mjs:37-41`).
        *   `reserveSlot<T extends { id: string }>(ordered: readonly T[], reserved: T | undefined, targetIndex: number, limit: number): T[]` — pins an eligible navigation item (such as Still's `'context'` at index 1) without mutating scores or requiring `group` (preserving `tests/still-density.test.mjs:8`).
        *   `fitWidthSlots(measurements: readonly { limit: number; width: number }[], available: number, maximum: number, previous?: number, slack?: { grow?: number; shrink?: number; hardMax?: number }): number` (defaults `grow: 12`, `shrink: 2`, `hardMax: 7`).
    *   **PII-free trace:**
        *   `DecisionTrace = { traceId: string; decisionId?: string; policyVersion: string; source: string; abstainReason?: string; degradedReason?: string; cacheLayer?: 'server' | 'browser'; cacheStatus?: 'hit' | 'miss' | 'shared' | 'bypass'; passTimings: Array<{ id: string; status: string; elapsedMs: number; reason?: string }>; errorCategories: string[]; selectedIds: string[]; constraintsComplete?: boolean; budgetExceeded?: boolean }`
        *   `buildDecisionTrace(input: DecisionTrace): DecisionTrace` — copies allowlisted scalar/array fields only.
*   **Rationale:** Centralizes every pure decision rule Still runs with zero domain imports and zero `core.ts -> async.ts` dependency inversion.

#### 2. `src/still/engine/context.ts` (Create — Phase 1)
*   **Type / Scope:** Pure TypeScript context-budgeting and retrieval module (zero external imports; may import types from `./core.ts` only if needed).
*   **Exact Exports & Contracts:**
    *   `EvidenceRow`, `EvidenceSource`, `EvidenceSection`, `EvidenceCoverage` + `evidenceRows()`, `evidenceSection()`, `computeEvidenceCoverage(sources, included, options: { meaning: string; requiredConstraintSections: readonly string[] })` — computes `constraintsComplete = requiredConstraintSections.every(key => sections[key]?.status === 'complete')`.
    *   `BudgetTrimStep = { kind: 'shift' | 'pop' | 'splice-where'; items: unknown[]; minLength: number; predicate?: (item: unknown) => boolean } | { kind: 'shorten'; apply: () => number }`
    *   `trimToBudget<T>(options: { value: T; maxBytes: number; steps: readonly BudgetTrimStep[]; finalizeCoverage: () => void; measureItemBytes?: (item: unknown) => number }): { bytes: number; budgetExceeded: boolean }` — computes initial UTF-8 byte length once (`TextEncoder` + `JSON.stringify`), tracks per-item and per-field byte deltas incrementally during `steps` (running in O(N) time without re-running `JSON.stringify` or `computeEvidenceCoverage()` inside loops), calls `finalizeCoverage()` once, runs one exact UTF-8 byte verification, executes at most one bounded fallback trim loop if coverage expansion crossed `maxBytes`, and returns the final `{ bytes, budgetExceeded }`.
    *   `DiversityCandidate<T>`, `DiversityContext`, `DiversityFacet<T>` + `selectByDiversity<T>(candidates, context, requestedLimit, options?)` — replaces `remaining.sort()` with an identical-comparator `O(K · N)` single-pass max-scan while keeping Still's exact Unicode word regex and English stopword list so `tests/still-decision-retrieval.test.mjs` and `worker/still-idea-assessment.ts` (`ideas-3`) produce identical selections.
*   **Rationale:** Fixes O(N²) context trimming and `O(K · N log N)` retrieval sorting inside the engine while preserving all 17 Still coverage sections, `< 20 KB` full-text retention, multibyte behavior, and D1 `version: 3` compatibility.

#### 3. `src/still/engine/async.ts` (Create — Phase 1)
*   **Type / Scope:** Pure TypeScript execution-budget and single-flight caching module (zero external imports; may import types from `./core.ts` only if needed).
*   **Exact Exports & Contracts:**
    *   `AdapterErrorCategory = 'timeout' | 'aborted' | 'rate-limited' | 'invalid-schema' | 'storage-error' | 'transport-error'`
    *   `ExecutionBudget`: constructor `(startedAt: number, timeoutMs: number, signal?: AbortSignal, now?: () => number)` with `remaining()`, `reason()`, `signal(maximumMs)`, `cancel()` (requiring injected `now` with no bare `Date.now` inside `engine/`).
    *   `sanitizeUsage(value: unknown): Record<string, number> | undefined` and `summarizeProviderPasses(requestedModel: string, passes)`.
    *   `stableKey(value: unknown): string` (deterministic sorted-key JSON serialization).
    *   `CacheEvent = { type: 'hit' | 'miss' | 'shared' | 'bypass' | 'evict' | 'skip-oversize' | 'pending-saturated'; keyBytes?: number; valueBytes?: number }`
    *   `MemoryCache<T>`: constructor accepting `{ accept, ttl?, latency?, age?, now: () => number, defaultTtlMs?, maxEntries?, maxBytes?, maxPending?, onEvent?: (event: CacheEvent) => void }`. Methods: `peek(key)`, `clearPending()`, `clear()`, and `run(key: string, load: (signal: AbortSignal) => Promise<T>, options?: boolean | { bypass?: boolean; signal?: AbortSignal })`.
        *   `bypass: true` removes any stored entry, increments a per-key monotonic sequence counter (`keySeq`), and starts a fresh pending load rather than coalescing onto an older non-bypass load. Write-back checks both `generation === this.generation` and `seq === this.keySeq.get(key)`.
        *   Each pending entry owns a detached `AbortController` and active waiter count. Waiters with an external `signal` race against their own abort listener (rejecting immediately with `AbortError` and decrementing the waiter count). Upstream `controller.abort()` fires only when the active waiter count hits `0`, or when `clear()`/`clearPending()` runs.
        *   0-arg loaders `() => Promise<T>` remain valid TypeScript callers for `worker/still-onboarding.ts` and `src/still/onboarding-client.ts`.
*   **Rationale:** Fixes live bypass and caller-abort races cleanly inside the engine while maintaining full backwards compatibility with all Still callers.

#### 4. `src/still/engine/index.ts` & `src/still/engine/EGM.md` (Create — Phase 1) & `src/still/EGM.md` (Modify — Phase 1)
*   **Type / Scope:** Barrel export (~12 lines) and EGM codebase contracts.
*   **Proposed Changes:** Re-export public symbols from `./core.ts`, `./context.ts`, and `./async.ts` in `src/still/engine/index.ts`; document the strict engine boundary, WinterCG allowlist, and side-effect-free contract in `src/still/engine/EGM.md`; register `engine/` in `src/still/EGM.md` (preserving existing invariant line 24 intact).

#### 5. `eslint.config.mjs` (Modify — Phase 1)
*   **Type / Scope:** Mechanical engine boundary enforcement.
*   **Proposed Changes:** Add scoped flat-config blocks for `src/still/engine/**/*.ts`:
    *   Override `languageOptions.globals` to **only** `{ AbortController: 'readonly', AbortSignal: 'readonly', TextEncoder: 'readonly', structuredClone: 'readonly' }` (explicitly replacing the global `globals.browser`/`globals.node`/`globals.serviceworker` merge so `window`, `document`, `fetch`, `process`, `Buffer`, `crypto`, `caches`, `indexedDB`, `setTimeout`, `globalThis`, `self`, etc. fail `no-undef`).
    *   Add `no-restricted-properties` blocking `Date.now`.
    *   Add `no-restricted-imports` with `{ patterns }` blocking all imports in `src/still/engine/core.ts` (`['*']`), allowing only `./core.ts` in `context.ts` and `async.ts` (`['*', '!./core.ts']`), and allowing only `./core.ts`, `./context.ts`, `./async.ts` in `index.ts` (blocking `../**`, `@/*`, `node:*`, bare Node built-ins, and all npm packages).

#### 6. `src/still/decision-types.ts` (Create — Phase 1) & `src/still/idea-actions.ts` (Modify — Phase 1)
*   **Type / Scope:** Still-local shared types leaf module (~25 lines) breaking all `import type` cycles.
*   **Proposed Changes:** Move `Position`, `Abilities`, `Action`, `Question`, `Answer`, and `RankingRow` type definitions into `src/still/decision-types.ts` (re-exported from `src/still/decisions.ts` for backwards compatibility). Update `src/still/idea-actions.ts:2` (along with `assessments.ts`, `decision-answer.ts`, `local-policy.ts`, `next-best.ts`, `presentation.ts`) to import those types from `./decision-types.ts` rather than `./decisions.ts`.

#### 7. `src/still/assessments.ts` (Modify — Phase 0 + Phase 1)
*   **Type / Scope:** Still enrichment adapter.
*   **Proposed Changes:**
    *   **Phase 0:** Add the defensive `make <= 1` check on line 71 of `refineMenu()` (`!(action.group === 'make' && actions.some(a => a.group === 'make'))`).
    *   Keep `refineMenu()`'s order-preserving in-place `replacedId` replacement semantics separate from greedy `fitSlots()`, and keep line 41 delegating to `selectDecisionEvidence()` (avoiding duplicated retrieval weights/tags). Update line 4 `import type` to `./decision-types.ts` in Phase 1.

#### 8. Thin Still Compatibility Wrappers: `src/still/decision-cache.ts` (Phase 0 + Phase 1) & `src/still/decision-budget.ts`, `src/still/decision-coherence.ts`, `src/still/decision-answer.ts`, `src/still/decision-evidence.ts`, `src/still/decision-retrieval.ts`, `src/still/toolbar-fit.ts` (Phase 1)
*   **Type / Scope:** Thin Still wrappers preserving existing exported symbols and defaults.
*   **Proposed Changes:**
    *   **Phase 0 (`src/still/decision-cache.ts` only):** Implement bypass isolation, refcounted detached `AbortSignal`, and per-key monotonic sequence write-back fencing in `DecisionMemo.run()` while keeping `clearPending()`, `clear()`, `peek()`, and 0-arg loaders working for `worker/still-onboarding.ts` and `src/still/onboarding-client.ts`.
    *   **Phase 1 (all 7 wrappers):** Delegate implementations to `src/still/engine/{core,context,async}.ts`, supplying Still defaults (`now: () => Date.now()`, `requestedModel: 'jev-latest'`, `maximum = 3`, `grow: 12` / `shrink: 2`, `requiredConstraintSections: ['focus.lockedConstraints']`, Still facet weights). Keep `src/still/decision-coherence.ts` imported by `src/still/decision-quality.ts` so `tests/still-decision-quality.test.mjs:173` provenance checks stay green and `scripts/evaluate-still-actions.mjs` hashes the transitive `src/still/engine/*.ts` closure automatically.

#### 9. `src/still/decisions.ts`, `src/still/local-policy.ts`, `src/still/next-best.ts`, `src/still/presentation.ts` (Modify — Phase 1)
*   **Type / Scope:** Still domain policy and presentation adapters.
*   **Proposed Changes:**
    *   Update `import type` lines to `./decision-types.ts` (removing all `import type` back-edges to `decisions.ts`).
    *   Replace all three duplicated greedy 4-slot / `make <= 1` / `group <= 2` loops (`src/still/decisions.ts:388-395`, `src/still/local-policy.ts:91-96`, `src/still/next-best.ts:59-65`) with `fitSlots()` from `./engine/core.ts`, passing Still's exact limit-reason labels (`'Four-action limit'`, `'One creation action limit'`, `'Two actions per group limit'`).
    *   Delegate `withDocumentReturn()` (`src/still/local-policy.ts:12-18`) to `reserveSlot()` from `./engine/core.ts` (preserving group-less item support and index-1 placement).
    *   Replace `buildDecisionState`'s sequential `while (byteSize() > 20_000)` loops (`src/still/decisions.ts:480-523`) with `trimToBudget()` + `computeEvidenceCoverage()` from `./engine/context.ts`, keeping all 17 coverage sections, exact trim order, `< 20 KB` field retention, and `focus.coverage` omission counters intact.
    *   Delegate `presentEvidence()` / `presentActions()` / `presentToolbar()` (`src/still/presentation.ts`) and `assessNextBest()` (`src/still/next-best.ts`) to `evaluateEmphasis()`, `presentSurface()`, and `evaluateNextBest()` in `./engine/core.ts`, preserving exact Still copy, `emptyProjectLead` override (`new-document`), yielding `defaultLead` (`new-project`), and `secondaryOnly` restrictions.

#### 10. `src/still/diagnostics.ts`, `src/still/app.ts`, `src/still/onboarding-client.ts` (Modify / Audit — Phase 0 + Phase 1)
*   **Type / Scope:** Still diagnostics, client shell, and onboarding client compatibility.
*   **Proposed Changes:**
    *   **Phase 0 (`src/still/app.ts:201-204`):** Pass `{ bypass, signal }` into `this.decisionMemory.run()` and bind `fetchDecision(..., upstreamSignal)` to the loader's detached signal so aborting one caller does not abort coalesced browser requests.
    *   **Phase 1 (`src/still/diagnostics.ts`):** Add optional precomputed `eligibility` and `evaluation` fields on `decisionDiagnostics()`'s `options` parameter so server callers avoid recomputing `evaluateEligibility` / `evaluateActions`, while keeping the exact `DecisionDiagnostics` v1 shape and supporting `app.ts:531` `localDiagnostics()` and direct unit tests unchanged.
    *   **Phase 1 (`src/still/app.ts`):** Keep `renderDock()`, `decide()`, and `toolbarSuggestions()` calling Still's exported wrapper names (`presentToolbar`, `presentActions`, `withDocumentReturn`, `fitToolbarLimit`) so AST-extracted tests (`tests/still-density.test.mjs:5-7`, `tests/still-generation-decision.test.mjs:70-93`) continue passing with zero binding changes; keep `toolbarDecisionSettled` and `ToolbarMotion` unchanged.
    *   **Audit (`src/still/onboarding-client.ts`):** Verify 0-arg `this.memo.run(key, () => this.request(...))` works unchanged with updated `DecisionMemo`.

#### 11. `worker/still-api.ts`, `worker/still-decision-store.ts`, `worker/still-idea-assessment.ts`, `worker/still-onboarding.ts` (Modify / Audit — Phase 0 + Phase 1)
*   **Type / Scope:** Server decision worker, D1 cache store, idea assessment, and onboarding worker compatibility.
*   **Proposed Changes:**
    *   **Phase 0 (`worker/still-api.ts`):**
        *   Add `actionContextKey` (already computed at line 80) to the isolate `MemoryCache` key payload at lines 125–127 (keeping D1 `durableKey` at `version: 3`).
        *   Link `request.signal` and NDJSON stream `cancel()` to a per-request `AbortController`, pass `{ bypass: input.cacheBypass === true, signal: requestController.signal }` into `decisionCache(env).run()`, and construct `DecisionBudget(preparationStarted, 10_000, upstreamSignal)` **inside** the `run()` loader so Caller A aborting/cancelling never cancels Caller B's coalesced passes.
        *   In `fallbackWithIdeas()` (lines 158–162), skip `finishIdeas()` when `reason` is `'busy'`, `'unavailable'`, or `'latency_budget'`.
    *   **Phase 1 (`worker/still-api.ts`, `worker/still-decision-store.ts`, `worker/still-idea-assessment.ts`):**
        *   Pass precomputed `eligibility` and `evaluation` to `decisionDiagnostics()` at line 147 when `input.developer === true`.
        *   Add an optional trailing `onError?: (category: AdapterErrorCategory, operation: string) => void` parameter to `readStoredDecision` and `writeStoredDecision` (`worker/still-decision-store.ts`, preserving positional arguments for `tests/still-history-store.test.mjs:127-133`), and wire the 4 `catch` blocks in `worker/still-idea-assessment.ts` (`lines 69, 91, 104, 106`) plus pass/stream/maintenance `catch` blocks in `worker/still-api.ts` to record `AdapterErrorCategory` values while preserving exact wire `'busy'`, `'unavailable'`, and `'uncertain'` strings.
        *   Emit one allowlist structured JSON log line per `/api/still/decision` response via `console.info(JSON.stringify({ event: 'still.decision', ...buildDecisionTrace(...) }))` (always on for both `developer === false` and `developer === true`, with fresh `traceId` per delivery and optional `decisionId?` when receipt creation ran). Keep `DecisionResponse` v1 and NDJSON `'initial'`/`'complete'` streaming unchanged.
    *   **Audit (`worker/still-onboarding.ts`):** Verify 0-arg `cache.run(key, async () => ...)` at line 57 works unchanged with updated `DecisionMemo`.

#### 12. Tests, Validation Registry & Backlog: `tests/still-engine.test.ts` (Create), Existing Still Test Suites, `tests/validation-registry.json`, `docs/backlog.md` (Modify)
*   **Type / Scope:** `node:test` unit/runtime regression coverage, inventory registration, and backlog tracking.
*   **Proposed Changes:**
    *   Create `tests/still-engine.test.ts` (`node:test`, registered in the `source` lane) covering:
        *   Static zero-import and minimal-global boundary verification across `src/still/engine/*.ts`.
        *   `inspectDistribution` (`score`, `choice`, `noul`), `evaluateEmphasis`, `evaluateNextBest`, `presentSurface` (including `emptyProjectLead` override, `defaultLead` yield, `secondaryOnly`, and `constraintsComplete: false` blocking), `resolveCoherence` (including exact reference equality when unchanged), `fitSlots` (4-slot / `make <= 1` / `group <= 2` + limit reasons), `reserveSlot` (group-less index-1 reservation), `fitWidthSlots`, and `buildDecisionTrace` allowlist invariants.
        *   `computeEvidenceCoverage`, O(N) `trimToBudget` (verifying `constraintsComplete: false` on locked-constraint shortening, `< 20 KB` retention, multibyte UTF-8 pressure, and `budgetExceeded` final check), and `selectByDiversity` `O(K · N)` parity.
        *   `ExecutionBudget` (injected clock + abort) and `MemoryCache` (`bypass: true` isolation, per-key sequence write-back fencing against superseded loads, refcounted detached `AbortSignal` where Waiter A aborting does not cancel Waiter B, `clearPending()`, 0-arg loader compatibility, and `onEvent` telemetry).
    *   Extend existing Still suites: `tests/still-decision-cache.test.mjs`, `tests/still-decision-cache-api.test.mjs` (detached abort across coalesced worker requests + `actionContextKey` isolate isolation), `tests/still-decision-evidence.test.mjs` (`> 20 KB` incremental trim parity), `tests/still-diagnostics-api.test.mjs` (`developer: false` structured telemetry log emission + precomputed diagnostics parity), `tests/still-next-actions-api.test.mjs` (Pass 1 outage skipping Pass 3), `tests/still-next-actions.test.mjs` (`assessments.ts:71` `make <= 1` guard), and `tests/still-decision-quality.test.mjs` (verifying `src/still/engine/*.ts` appears in the provenance receipt closure).
    *   Run `pnpm validate:inventory:update`, review the `tests/validation-registry.json` diff, and update [the central backlog](../backlog.md).

### Verification Plan

Run in dependency order per [the validation guide](../validation.md):

*   **Static Types & Lint Boundary:**
    *   `pnpm typecheck`
    *   `pnpm lint` (verifying `eslint.config.mjs` minimal WinterCG globals, restricted imports, and `Date.now` ban on `src/still/engine/**/*.ts`)
*   **Inventory Registration (with diff review):**
    *   `pnpm validate:inventory:update`
    *   Inspect `git diff tests/validation-registry.json` to confirm `tests/still-engine.test.ts` is assigned to the `source` lane and no existing test lanes shifted unexpectedly.
    *   `pnpm validate:inventory`
*   **Registered `source` Lane Suites:**
    *   `pnpm test:source tests/still-engine.test.ts tests/still-api.test.mjs tests/still-decision-answer.test.mjs tests/still-decision-cache.test.mjs tests/still-decision-coherence.test.mjs tests/still-decision-lab.test.mjs tests/still-decision-retrieval.test.mjs tests/still-decision-timing.test.mjs tests/still-density.test.mjs tests/still-diagnostics.test.mjs tests/still-local-policy.test.mjs tests/still-next-actions.test.mjs tests/still-presentation.test.mjs tests/still-toolbar-fit.test.mjs tests/still-toolbar-transport.test.mjs tests/still.test.mjs`
*   **Registered `runtime` Lane Suites:**
    *   `pnpm test:runtime tests/still-action-outcomes.test.mjs tests/still-action-outcomes-authorization.test.mjs tests/still-decision-cache-api.test.mjs tests/still-decision-context.test.mjs tests/still-decision-evidence.test.mjs tests/still-decision-quality.test.mjs tests/still-diagnostics-api.test.mjs tests/still-generation-decision.test.mjs tests/still-history-store.test.mjs tests/still-idea-assessment.test.mjs tests/still-idea-opportunities.test.mjs tests/still-latency.test.mjs tests/still-next-actions-api.test.mjs tests/still-next-best.test.mjs tests/still-onboarding.test.mjs tests/still-refresh-repair.test.mjs`
*   **Frozen `still-26` Quality Replay Matrix (Before/After Receipt Diff):**
    *   Run all three SHA-256-frozen fixtures (`<= 20 KB`) across all policies and all three ablations, saving receipts before and after edits and verifying identical `cases` and `summaries`:
        *   `pnpm evaluate:still-actions --fixture tests/fixtures/still-action-quality-v1.json --ablations full,without-next-best,without-support`
        *   `pnpm evaluate:still-actions --fixture tests/fixtures/still-action-quality-v2.json --ablations full,without-next-best,without-support`
        *   `pnpm evaluate:still-actions --fixture tests/fixtures/still-action-quality-holdout-v2.json --ablations full,without-next-best,without-support`
*   **Synthetic Toolbar Suite, Build & Artifact Check:**
    *   `pnpm test:still-toolbar` (executes 7 Node toolbar/transport unit tests plus 6 Playwright browser suites against an owned synthetic Vite source server)
    *   `pnpm build`
    *   `pnpm test:artifact tests/still-routes-server.test.mjs`

--------------------------------------------------------------------------------

*Drafted with EGM*
