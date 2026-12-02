# Image Adapter Evaluation Corpora

## Overview
Defines six versioned 50-case image-adapter evaluation corpora (`v1` through `v6`) spanning 10 creative themes across 5 capability categories (`composition`, `typography`, `spatial`, `material`, `reference`), chaining `structuredClone` derivations so newer provider and prompt contracts evaluate identical semantic tasks under distinct versioned case IDs.

## Interface
- `[canvas-image-corpus-v1.ts:IMAGE_ADAPTER_CORPUS_VERSION]` Exported version constant `'canvas-image-corpus-v1'`.
- `[canvas-image-corpus-v1.ts:ImageAdapterEvaluationCase]` Exported TypeScript type `{ id, title, category: 'composition' | 'typography' | 'spatial' | 'material' | 'reference', snapshot, direction, options: { quality: 'low' | 'medium' | 'high', size: `${number}x${number}`, outputFormat: ImageOutputFormat, promptTechnique: PromptTechnique, referenceAsset?: string, referenceMode?: ReferencePixelMode }, rubric: string[] }`.
- `[canvas-image-corpus-v1.ts:IMAGE_ADAPTER_EVALUATION_CORPUS]` Exported 50-case `ImageAdapterEvaluationCase[]` (10 themes × 5 variants cycling `1024x1024`/`1536x1024`/`1024x1536` sizes, `prose`/`bullets`/`json`/`xml` prompt techniques, `png`/`jpeg` formats, and 4 `public/` reference image paths with `preserve_composition`/`inspiration` modes).
- `[canvas-image-corpus-v2.ts:IMAGE_ADAPTER_CORPUS_VERSION]` Exported version constant `'canvas-image-corpus-v2'`.
- `[canvas-image-corpus-v2.ts:IMAGE_ADAPTER_EVALUATION_CORPUS]` Exported 50-case `ImageAdapterEvaluationCase[]` deep-cloned from `v1` with `v2-` ID prefixes, normalized to `1024x1024` square format, mapping `'webp'` `outputFormat` to `'png'`, and updated `direction.scene` text for `preserve_composition` and loose-inspiration reference cases.
- `[canvas-image-corpus-v3.ts:IMAGE_ADAPTER_CORPUS_VERSION]` Exported version constant `'canvas-image-corpus-v3'`.
- `[canvas-image-corpus-v3.ts:IMAGE_ADAPTER_EVALUATION_CORPUS]` Exported 50-case `ImageAdapterEvaluationCase[]` deep-cloned from `v2` with `v2-` IDs re-prefixed to `v3-`.
- `[canvas-image-corpus-v4.ts:IMAGE_ADAPTER_CORPUS_VERSION]` Exported version constant `'canvas-image-corpus-v4'`.
- `[canvas-image-corpus-v4.ts:IMAGE_ADAPTER_EVALUATION_CORPUS]` Exported 50-case `ImageAdapterEvaluationCase[]` deep-cloned from `v3` with `v3-` IDs re-prefixed to `v4-`.
- `[canvas-image-corpus-v5.ts:IMAGE_ADAPTER_CORPUS_VERSION]` Exported version constant `'canvas-image-corpus-v5'`.
- `[canvas-image-corpus-v5.ts:IMAGE_ADAPTER_EVALUATION_CORPUS]` Exported 50-case corpus deep-cloned from `v4` with `v4-` IDs re-prefixed to `v5-`.
- `[canvas-image-corpus-v6.ts:IMAGE_ADAPTER_CORPUS_VERSION]` Exported version constant `'canvas-image-corpus-v6'`.
- `[canvas-image-corpus-v6.ts:IMAGE_ADAPTER_EVALUATION_CORPUS]` Exported 50-case corpus deep-cloned from `v5` with `v5-` IDs re-prefixed to `v6-`.

## Invariants
- `[canvas-image-corpus-v1.ts:IMAGE_ADAPTER_EVALUATION_CORPUS]` Module-load assertion throws `Error('image_adapter_corpus_must_contain_50_cases')` if `IMAGE_ADAPTER_EVALUATION_CORPUS.length !== 50`.
- `[canvas-image-corpus-v2.ts:IMAGE_ADAPTER_EVALUATION_CORPUS]` Module-load assertion throws `Error('image_adapter_v2_corpus_must_contain_50_cases')` if length `!== 50`; normalizes `options.size` to `'1024x1024'`, maps `'webp'` to `'png'`, and clones `v1` via `structuredClone` so `v1` remains unmutated.
- `[canvas-image-corpus-v3.ts:IMAGE_ADAPTER_EVALUATION_CORPUS]` Module-load assertion throws `Error('image_adapter_v3_corpus_must_retain_50_cases')` if `V1_CORPUS.length !== IMAGE_ADAPTER_EVALUATION_CORPUS.length || IMAGE_ADAPTER_EVALUATION_CORPUS.length !== 50`; clones `v2` via `structuredClone`.
- `[canvas-image-corpus-v4.ts:IMAGE_ADAPTER_EVALUATION_CORPUS]` Module-load assertion throws `Error('image_adapter_v4_corpus_must_retain_50_cases')` if `V1_CORPUS.length !== IMAGE_ADAPTER_EVALUATION_CORPUS.length || IMAGE_ADAPTER_EVALUATION_CORPUS.length !== 50`; clones `v3` via `structuredClone`.
- `[canvas-image-corpus-v5.ts:IMAGE_ADAPTER_EVALUATION_CORPUS]` Deep-clones `v4` cases via `structuredClone` before re-prefixing `v4-` to `v5-`.
- `[canvas-image-corpus-v6.ts:IMAGE_ADAPTER_EVALUATION_CORPUS]` Deep-clones `v5` cases via `structuredClone` before re-prefixing `v5-` to `v6-`.

## Side Effects
- None

## Verification
- Run: `pnpm test`
