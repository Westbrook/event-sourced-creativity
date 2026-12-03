# Still Recommendation Engine

## Overview
Pure, zero-external-import TypeScript recommendation primitives extracted from and actively exercised by Still: probability-distribution validation, evidence and surface emphasis/abstention, coherence invalidation, greedy slot and width-probe fitting, field-aware evidence coverage, O(N) incremental context budget trimming, O(K*N) diversity retrieval, execution budgeting, abort-isolated single-flight LRU caching, and allowlist PII-free telemetry traces.

## Interface
- `[core.ts]` `ANSWER_TOLERANCE`, `DEFAULT_EMPHASIS_POLICY`, `DEFAULT_NEXT_BEST_POLICY`, `inspectDistribution`, `inspectScoreDistribution`, `evaluateEmphasis`, `evaluateNextBest`, `presentSurface`, `resolveCoherence`, `fitSlots`, `reserveSlot`, `fitWidthSlots`, `buildDecisionTrace`, and their TypeScript types (`DistributionQuestion`, `DistributionAnswer`, `DistributionQuality`, `InspectedDistribution`, `EmphasisEvidence`, `EmphasisDecision`, `NextBestCandidateAnswer`, `NextBestEvaluation`, `SurfacePresentationOptions`, `SlotPolicy`, `DecisionTrace`, `DecisionTracePass`).
- `[context.ts]` `evidenceRows`, `evidenceSection`, `computeEvidenceCoverage`, `utf8JsonBytes`, `trimToBudget`, `selectByDiversity`, and their TypeScript types (`EvidenceRow`, `EvidenceSource`, `EvidenceSection`, `EvidenceCoverage`, `BudgetTrimStep`, `DiversityCandidate`, `DiversityContext`).
- `[async.ts]` `ExecutionBudget`, `sanitizeUsage`, `summarizeProviderPasses`, `stableKey`, `DEFAULT_CACHE_TTL_MS`, `MemoryCache`, and their TypeScript types (`AdapterErrorCategory`, `ProviderPassSummary`, `CacheStatus`, `CacheEvent`, `MemoryCacheOptions`, `CacheRunOptions`).
- `[index.ts]` Barrel re-exporting `./core.ts`, `./context.ts`, and `./async.ts`.

## Invariants
- Strict zero-external-import DAG enforced by `eslint.config.mjs`: `core.ts` imports nothing; `context.ts` and `async.ts` may import only `./core.ts`; `index.ts` re-exports only sibling engine modules. No imports from `../**`, `@/*`, `node:*`, or npm packages.
- Explicit minimal WinterCG global allowlist (`AbortController`, `AbortSignal`, `TextEncoder`, `structuredClone` only). No DOM, Worker, or Node globals (`window`, `document`, `fetch`, `process`, `Buffer`, `crypto`, `caches`, `indexedDB`, `setTimeout`, `globalThis`) and no bare `Date.now` calls; callers inject clocks (`now`) and identifiers (`traceId`).
- `[core.ts:resolveCoherence]` returns the exact input object reference when no invalidation reason applies.
- `[context.ts:computeEvidenceCoverage]` marks `constraintsComplete = false` whenever any required constraint section is omitted or field-shortened.
- `[async.ts:MemoryCache]` isolates `bypass: true` loads from in-flight non-bypass pending loads with per-key monotonic sequence write-back fencing, and detaches caller `AbortSignal`s via refcounting so one caller aborting does not cancel coalesced waiters.

## Side Effects
- None. All modules are pure in-memory computations; `MemoryCache` mutates only its own instance maps and aborts only its own owned `AbortController`s.

## Verification
- Run: `pnpm typecheck && pnpm lint && pnpm test:source tests/still-engine.test.ts`
