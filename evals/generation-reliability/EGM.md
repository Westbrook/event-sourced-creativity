# Generation Reliability Evaluation Framework

## Overview
Offline-first, content-addressed experimental framework for image-generation reliability studies, combining sealed dry-run manifests, synthetic case corpora, financial and capability qualification worksheets, blinded fidelity scoring, zero-retry reuse/reconciliation logic, and a disabled-by-default SQLite-backed durable execution bridge. Its child packages extend this core with synthetic E2a prompt-provenance capture, the native generation-study host, and H4/H5 preparation workflows.

## Interface
- `[core.mjs:VERSION]` Exported schema version constant (`'generation-reliability-v1'`).
- `[core.mjs:SOURCE_REVISION]` Exported pinned source revision SHA constant.
- `[core.mjs:canonical]` Exported deterministic sorted-key JSON serializer rejecting non-JSON and non-finite values.
- `[core.mjs:hash]` Exported SHA-256 hex digest helper for strings, Buffers, or canonicalized objects.
- `[core.mjs:freeze]` Exported recursive `Object.freeze` helper.
- `[core.mjs:seal]` Exported helper that deep-clones, content-hashes into `${kind}:${sha256}`, and freezes an artifact.
- `[core.mjs:verifySeal]` Exported validator verifying an artifact's sealed `${kind}:${sha256}` identity.
- `[core.mjs:HIST]` Exported sealed historical incident baseline metadata (hashes and counts only, no prompt text).
- `[core.mjs:PROD]` Exported sealed production routing baseline metadata.
- `[core.mjs:freezeCase]` Exported helper sealing a synthetic evaluation case with source/planner/prompt/reference hashes and literal coverage checks.
- `[core.mjs:validateCoverage]` Exported validator checking requirement definitions and literal prompt anchor presence.
- `[core.mjs:validateCorpus]` Exported validator verifying case seals, uniqueness, component hashes, coverage, and reference digests.
- `[core.mjs:factorDiff]` Exported helper computing sorted dotted paths of differing keys between two config objects.
- `[core.mjs:makeCell]` Exported helper sealing a CTRL experiment cell with literal coverage and exact factor isolation against its parent.
- `[core.mjs:assertRequestedModel]` Exported guard asserting `request.model === cell.config.model`.
- `[core.mjs:makeManifest]` Exported builder producing a sealed dry-run manifest with hash-interleaved trials, planned call budgets, stop rules, and gates.
- `[core.mjs:validateManifest]` Exported validator verifying manifest/cell/trial seals, frozen input hashes, factor isolation, zero-execution counts, and offline-only flags.
- `[cases.mjs:CASES]` Exported six frozen synthetic evaluation cases across literary, portrait, spatial, typography, and negative strata.
- `[cases.mjs:REFERENCES]` Exported two synthetic mock reference descriptors (`fixtureOnly: true`).
- `[cases.mjs:legacyCorpusInventory]` Exported helper inventorying `evals/image-adapters/canvas-image-corpus-v6.ts` cases as `execution: 'not_scheduled'` without running its runner.
- `[catalog.mjs:EXPERIMENTS]` Exported 30 single-factor experiment recipe definitions (`E0a`–`E16`).
- `[catalog.mjs:COMBINATIONS]` Exported 10 factorial/adoption combination definitions (`C1`–`C10`).
- `[catalog.mjs:exampleManifests]` Exported generator producing sealed dry-run example manifests for all experiments and combinations.
- `[catalog.mjs:firstScreen]` Exported generator producing the 6-stratum × 3-repetition × 2-arm dry-run manifest for `first-screen-proposed-E2a`.
- `[capabilities.mjs:capabilityInput]` Exported projection from cell config into worker capability/financial qualification input.
- `[capabilities.mjs:qualifyCell]` Exported plan-only capability/operation resolution and financial qualification check via `worker/image-operation-capabilities.ts` and `worker/image-financial-qualification.ts`.
- `[techniques.mjs:frozenTechniqueComparison]` Exported comparison across all `PROMPT_TECHNIQUES` via `src/model/prompt-structures.ts` on frozen source/direction without invoking a planner.
- `[private-fixture.mjs:verifyPrivateIncident]` Exported offline hash/byte/codepoint verifier for a private `HIST` prompt file under caller-supplied access and retention bounds.
- `[sunburst-financial.mjs:F2_VERSION]` / `[sunburst-financial.mjs:F2_REVIEWED_AT]` / `[sunburst-financial.mjs:F2_REVIEW_EXPIRES_AT]` / `[sunburst-financial.mjs:F2_CELL]` / `[sunburst-financial.mjs:F2_STAGE_INVENTORY]` / `[sunburst-financial.mjs:F2_PRICING_EVIDENCE]` Exported frozen F2 pricing/stage/cell worksheet constants.
- `[sunburst-financial.mjs:qualifySunburstFinancialCell]` Exported builder returning a sealed `'f2-financial'` offline evidence worksheet and gap list.
- `[sunburst-financial.mjs:estimateUncachedSunburstReceipt]` Exported conservative uncached upper-rate microusd calculator for observed text-only Sunburst usage receipts.
- `[results.mjs:COST_STAGES]` Exported ordered list of 8 accounted cost stages.
- `[results.mjs:RUBRIC]` Exported frozen `fidelity-v1` 0–4 scoring rubric and acceptance criteria.
- `[results.mjs:blindedReview]` Exported HMAC-SHA256 blinded reviewer item and private unblinding key generator.
- `[results.mjs:fidelity]` Exported blinded fidelity evaluator checking usability, safety, and critical intent loss.
- `[results.mjs:costs]` Exported per-operation cost deduplicator aggregating known microusd and unknown call counts across `COST_STAGES`.
- `[results.mjs:summarize]` Exported trial summary validator/aggregator computing paired case deltas, deterministic 2,000-sample case bootstrap 95% CI, latency p50/p95, and `pauseRequired`.
- `[results.mjs:runMockTrials]` Exported offline fixture-driven trial runner enforcing per-trial/cumulative mock budgets and stop rules with zero provider calls.
- `[results.mjs:mockCompleted]` Exported helper constructing a synthetic completed trial fixture record.
- `[reuse.mjs:legacyResumeView]` Exported projector normalizing legacy provider receipt shapes into `'uncertain'` state without upgrading evidence.
- `[reuse.mjs:reuseDecision]` Exported pure zero-submit admission check returning `reuse_completed`, `reconcile_original`, `hold_unknown_original`, `hold_completed_evidence_mismatch`, or `new_trial_required`.
- `[reuse.mjs:reconcileOriginal]` Exported bounded read-only original-request reconciler (`status` and conditional `result`, max 2 reads, never submits).
- `[execution-plan.mjs:BRIDGE_VERSION]` / `[execution-plan.mjs:STAGES]` Exported durable bridge envelope version (`'generation-durable-bridge-v1'`) and ordered stages (`['moderation', 'image', 'storage']`).
- `[execution-plan.mjs:safetyIdentifier]` Exported deterministic `forma_${sha256(ownerId).slice(0, 32)}` user identifier builder.
- `[execution-plan.mjs:reviewedRequests]` Exported builder for exact HTTP and custody request payloads of a reviewed direct Sunburst high PNG cell.
- `[execution-plan.mjs:makeExecutionPlan]` / `[execution-plan.mjs:validateExecutionPlan]` / `[execution-plan.mjs:operationKey]` Exported functions sealing, validating, and content-keying `'execution'` envelopes.
- `[execution-journal.mjs:ExecutionJournal]` Exported synchronous SQLite journal class per authority domain (`constructor`, `identity`, `close`, `read`, `events`, `transaction`).
- `[execution-bridge.mjs:DurableExecutionBridge]` Exported disabled-by-default durable stage orchestrator (`access`, `permit`, `checkExpiry`, `retain`, `hold`, `evidence`, `run`, `accepted`, `checkpointResult`, `reuse`, `stop`, `reconcile`).
- `[execution-summary.mjs:executionSummary]` Exported journal-only summarizer computing trial/stage counts, unknown financial exposure, known spend, and content outcomes.
- `[first-compiler-study.mjs:firstCompilerStudy]` Exported async builder assembling and validating the sealed H-C provenance feasibility execution plan from `./e2a/`, `docs/evidence/f2-sunburst/financial-gate.json`, and 17 hashed runtime source files.
- Subdirectories:
  - `./e2a/`: [./e2a/EGM.md](./e2a/EGM.md) - Synthetic E2a prompt-provenance control fixture, offline capture/diff sealer, and review HTML.
  - `./native-host/`: [./native-host/EGM.md](./native-host/EGM.md) - Disabled-by-default native generation-study host runtime, D1 authority/schema guards, transport, and financial reconciliation.
  - `./preparation/`: [./preparation/EGM.md](./preparation/EGM.md) - Offline-verified H4/H5 preparation subsystem, source-freeze adapter, single-shot transport, and financial/schema guards.

## Invariants
- `[core.mjs:canonical]` Rejects `undefined`, functions, symbols, and non-finite numbers (`non_json_identity`) and enforces sorted object keys.
- `[core.mjs:verifySeal]` Throws `${kind}_identity_mismatch` if `id !== `${kind}:${hash(body)}``.
- `[core.mjs:freezeCase]` Requires complete case fields (`case_incomplete`), synthetic-only privacy (`private_case_requires_authorized_external_fixture`), and full literal requirement coverage.
- `[core.mjs:validateCoverage]` Rejects missing/duplicate requirement IDs or empty `mustContain` (`invalid_requirement`) and any missing literal prompt anchor (`semantic_coverage_missing:...`).
- `[core.mjs:validateCorpus]` Enforces unique case IDs/keys, intact seals and component hashes, and 64-hex `bytesHash` plus dimensions/role/provenance on references (`reference_incomplete`).
- `[core.mjs:makeCell]` Enforces exact equality between `allowedFactors` and `factorDiff(parent.config, config)` (`factor_isolation:...`).
- `[core.mjs:assertRequestedModel]` Throws `actual_requested_model_mismatch` if `request.model !== cell.config.model`.
- `[core.mjs:makeManifest]` Requires integer `repetitions >= 1` (`invalid_repetitions`) and pins `mode: 'dry-run'`, `spendAuthorized: false`, `authorizedCostMicrousd: 0`, `maxConcurrent: 1`, `maxUnreconciled: 0`.
- `[core.mjs:validateManifest]` Rejects tampered seals, duplicate cells, mismatched frozen hashes, invalid parent links or disallowed factor changes, trial mismatches, non-zero dry-run counts, or live/spend-authorized manifests (`offline_only`).
- `[capabilities.mjs:qualifyCell]` Asserts `plan.requestedModel === cell.config.model` and always returns `liveAdmitted: false`, `financialMaximumMicrousd: null`, `financialStatus: 'unqualified'`.
- `[techniques.mjs:frozenTechniqueComparison]` Requires frozen `source`, `direction.scene`, and `settings`; rejects non-fitting or compacted prompt builds; enforces exact reproduction when `capturedPrompt` is supplied; keeps `plannerCalls: 0`.
- `[private-fixture.mjs:verifyPrivateIncident]` Enforces `access.authorized === true`, `access.purpose === 'offline-incident-verification'`, non-empty `ownerScope`, unexpired retention (`now < min(access.retentionExpiresAt, HIST.retentionExpiresAt)`), non-symlink regular file (`O_NOFOLLOW`), and exact `HIST` byte/hash/character counts.
- `[sunburst-financial.mjs:qualifySunburstFinancialCell]` Always emits `available: false`, `maximumCostMicrousd: null`, `providerEnforcedChargeCap: false`, `authorizedAllowanceMicrousd: 0`, `newDispatchAllowed: false`, and records explicit gap codes for any deviation from `F2_CELL`, `F2_STAGE_INVENTORY`, review window, prompt bounds, capture hashes, or `directionProvenance`.
- `[sunburst-financial.mjs:estimateUncachedSunburstReceipt]` Returns `null` unless all token counts are non-negative safe integers with `imageInputTokens === 0`, `inputTokens === textInputTokens`, and `totalTokens === inputTokens + outputTokens`.
- `[results.mjs:blindedReview]` Requires `secret` length `>= 16` and planned trials; strips arm/model/provider/prompt metadata from reviewer output.
- `[results.mjs:fidelity]` Rejects unknown requirement IDs and non-integer or out-of-`[0, 4]` scores; flags `criticalIntentLoss` when any critical requirement scores `< 3`.
- `[results.mjs:costs]` Validates stage membership and `operationId`, rejects conflicting duplicate receipts, and requires non-negative safe integers or `null`.
- `[results.mjs:summarize]` Rejects unplanned/duplicate/uninitiated records, invalid statuses, incomplete `callCounts`, dispatched trials with `callCounts.media < 1`, or cost receipts exceeding `callCounts`; sets `pauseRequired` on unsafe output, critical intent loss, or `unknownCalls > 0`.
- `[results.mjs:runMockTrials]` Requires non-negative safe integer `maximumCostMicrousd` and halts on missing fixture, unqualified estimate, budget bound, `pauseRequired`, `stopCause`, or overrun with `actualProviderCalls: 0`.
- `[reuse.mjs:reuseDecision]` Never authorizes new submissions (`generationSubmissions: 0`); permits `reuse_completed` only when `trialId`, `cellId`, and `hash(artifactBytes) === retained.contentHash` match.
- `[reuse.mjs:reconcileOriginal]` Requires integer `maxReads` in `[0, 2]`, never invokes any submit method, and rejects mismatched provider/`requestId` responses.
- `[execution-plan.mjs:reviewedRequests]` Permits only `gpt-image-2.5-sunburst`, `/v1/images/generations`, `high`, `1536x1024`, `png`, 0 references, `stream: false`, `moderation: null`, `planner.mode: 'frozen'`, `checker.mode: 'off'`, `/^forma_[a-f0-9]{32}$/` user, and already-trimmed prompt (`reviewed_cell_unsupported`).
- `[execution-plan.mjs:validateExecutionPlan]` Enforces `'execution'` seal, `version === BRIDGE_VERSION`, `execution === 'disabled'`, `authorizedCostMicrousd === 0`, `maximumCostMicrousd === null`, `providerEnforcedChargeCap === false`, exact canonical `reviewedRequests` match, capture hash equality, and exact planned call counts.
- `[execution-journal.mjs:ExecutionJournal]` Refuses symlinks (`O_NOFOLLOW`), asserts regular file (`journal_not_file`), enforces `0o600` permissions and `PRAGMA synchronous=FULL`, and rejects async/thenable transaction callbacks.
- `[execution-bridge.mjs:DurableExecutionBridge]` Disabled by default (`enabled=false`); snapshots/freezes plan before first `await`; enforces `runtimeIdentity`, unexpired authority bound to `journal.identity` and `scope`, `plan.preparation.required === false`, concurrency limit 1, zero unresolved exposure, allowance bounds, no automatic retries, claimed-once stage/custody keys, single-result clear moderation, SHA-256 artifact checks, sanitized error codes (`host_operation_failed`), and max 2 read-only reconciliation calls.
- `[first-compiler-study.mjs:firstCompilerStudy]` Enforces sealed `e2a-capture` parity with `captureE2aFixture(newCurrentE2aFixture())`, sealed `f2-financial` gate, exact `before.txt`/`after.txt` byte/hash parity, F2 prompt qualification match, and `validateExecutionPlan(plan)`.

## Side Effects
- `[execution-journal.mjs:ExecutionJournal]` Opens/creates (`O_CREAT|O_RDWR|O_NOFOLLOW`), stats, `chmod`s (`0o600`), reads, and writes a local SQLite database file (`DatabaseSync`).
- `[execution-bridge.mjs:DurableExecutionBridge]` Reads and transactionally mutates `ExecutionJournal` and invokes injected host callbacks on `authority`, `custody`, and `transport`.
- `[execution-summary.mjs:executionSummary]` Reads state and events from the provided `ExecutionJournal`.
- `[first-compiler-study.mjs:firstCompilerStudy]` Reads `./e2a/artifacts/{capture.json,before.txt,after.txt}`, `docs/evidence/f2-sunburst/financial-gate.json`, and 17 workspace source files via `node:fs/promises`.
- `[private-fixture.mjs:verifyPrivateIncident]` Opens (`O_RDONLY|O_NOFOLLOW`), stats, reads, and closes a local private incident file.
- `[reuse.mjs:reconcileOriginal]` Invokes caller-supplied `transport.status` and `transport.result` read callbacks.

## Verification
- Run: `pnpm test`
