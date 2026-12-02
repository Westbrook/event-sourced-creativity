# Generation Reliability E2a Fixture & Capture

## Overview
Defines the synthetic-only E2a prompt-provenance control fixture, offline baseline-vs-E2a capture/diff/ledger sealer, and static HTML review summary for verifying `compileE2aPrompt` without external provider calls or private authority inputs.

## Interface
- `[capture.mjs:E2A_SETTINGS]` Exported deeply frozen provider/render configuration constant (`provider: 'openai'`, `model: 'gpt-image-2.5-sunburst'`, `quality: 'high'`, `size: '1536x1024'`, `endpoint: '/v1/images/generations'`, `route: 'direct'`, `streaming: false`, `outputFormat: 'png'`, `moderation: 'omitted'`, `references: []`).
- `[capture.mjs:exactPromptDiff]` Exported function `(before, after)` computing a single-replacement diff preserving unchanged prefix/suffix with UTF-16 (`textOffset`, `beforeEnd`, `afterEnd`), UTF-8 (`byteOffset`, `beforeBytes`, `afterBytes`, `removedUtf8Hex`, `insertedUtf8Hex`), and SHA-256 (`beforeHash`, `afterHash`) metrics.
- `[capture.mjs:captureE2aFixture]` Exported function `(input)` compiling baseline and E2a `'prose'` prompts via `compileE2aPrompt`, verifying requirement coverage and source-path ledger fidelity, and returning a sealed `e2a-capture` envelope (`schemaVersion: 1`, `evidenceClass: 'new-current-synthetic-control'`, `historicalReplay: false`, `calls: { planner: 0, moderation: 0, image: 0, evaluator: 0 }`).
- `[fixture.mjs:newCurrentE2aFixture]` Exported factory `()` returning the synthetic control fixture (`key: 'e2a-new-current-synthetic-v1'`, `privacy: 'synthetic'`, `directionProvenance: 'synthetic-authored-fixture'`, `sourceRevision: '2a0caa914a0c57002f9b69ff3b60cb3d6d8a687f'`) with 6 facts, 2 relationships, 1 pin, 1 standing constraint, 13 critical requirements, 1 `approved-context-proposal-v1` binding on `fixture-research`, and `originalPrompt` built via `buildBoundedPromptRepresentation`.
- `[index.html]` Static HTML review document (no `<script>` tags) presenting `e2a-approved-proposal-provenance-v1` metrics, before/after prompts with SHA-256 digests, requirement coverage table, and relative links to `artifacts/capture.json`, `artifacts/exact-diff.json`, `artifacts/semantic-ledger.json`, `artifacts/before.txt`, and `artifacts/after.txt`.

## Invariants
- `[capture.mjs:E2A_SETTINGS]` Deeply frozen via `freeze(...)` so fixed capture settings cannot be mutated.
- `[capture.mjs:captureE2aFixture]` Rejects non-synthetic inputs unless `input.privacy === 'synthetic'` and `input.directionProvenance === 'synthetic-authored-fixture'`, throwing `Error('e2a_fixture_only_no_private_authority')`.
- `[capture.mjs:captureE2aFixture]` Deep-clones `input` via `structuredClone(input)` before compilation and seals the returned envelope via `seal('e2a-capture', ...)`.
- `[capture.mjs:captureE2aFixture]` Requires uncompacted baseline compilation (`!before.fits || before.compacted` throws `Error('e2a_requires_uncompacted_baseline')`).
- `[capture.mjs:captureE2aFixture]` Requires `typeof originalPrompt === 'string'` and `before.prompt === originalPrompt`, otherwise throws `Error('e2a_original_prompt_not_reproduced')`.
- `[capture.mjs:captureE2aFixture]` Enforces literal requirement coverage on `after.prompt` via `validateCoverage(caseRecord, after.prompt)`.
- `[capture.mjs:captureE2aFixture]` Enforces that every JSON Pointer leaf in `source` is either explicitly listed in `after.privateProjection.removed` or JSON-equal at the same path in `after.privateProjection.snapshot`, otherwise throws `Error('e2a_unapproved_source_change:<path>')`.
- `[capture.mjs:captureE2aFixture]` Enforces that every requirement declares non-empty `sourcePaths` and no requirement source path is missing (`undefined`) in `source` or present in `removals`, otherwise throws `Error('e2a_requirement_source_missing:<requirement.id>')`.

## Side Effects
- None

## Verification
- Run: `pnpm test`
