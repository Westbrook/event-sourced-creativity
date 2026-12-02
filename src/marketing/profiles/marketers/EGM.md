# Marketing Profile: Marketers

## Overview
Localized marketing copy override dictionaries (Arabic, English, French, Japanese) for the marketing and brand teams audience profile centered on the fictional "LUMEN & LEAF" campaign "The Brighter Hour".

## Interface
- `[ar.ts:default]` Default export `messages`: readonly 167-key Arabic (`ar`) override dictionary for `Partial<Record<MarketingMessageKey, string>>` covering hero, campaign demo, format overrides (including `formatVideo`), process, team governance, trust, proof section (including `proofImageBadge`), and full story/scene/presentation/storyboard previews.
- `[en.ts:default]` Default export `messages`: readonly 167-key English (`en`) override dictionary for `Partial<Record<MarketingMessageKey, string>>` for the marketing teams profile.
- `[fr.ts:default]` Default export `messages`: readonly 167-key French (`fr`) override dictionary for `Partial<Record<MarketingMessageKey, string>>` for the marketing teams profile.
- `[ja.ts:default]` Default export `messages`: readonly 167-key Japanese (`ja`) override dictionary for `Partial<Record<MarketingMessageKey, string>>` for the marketing teams profile.

## Invariants
- `[ar.ts:messages]` Constrained at compile time via `as const satisfies Partial<Record<MarketingMessageKey, string>>` against `MarketingMessageKey` imported from `../../locales/en`; uses Unicode LRI/PDI bidi isolate characters (`\u2066`/`\u2069`, 27 pairs in `ar.ts`) around embedded Latin brand/campaign phrases (`LUMEN & LEAF`, `The Brighter Hour`, `Make an hour worth keeping.`).
- `[en.ts:messages]` Constrained at compile time via `as const satisfies Partial<Record<MarketingMessageKey, string>>` against `MarketingMessageKey` imported from `../../locales/en`; shares the exact same 167 override keys across `ar.ts`, `en.ts`, `fr.ts`, and `ja.ts`.
- `[fr.ts:messages]` Constrained at compile time via `as const satisfies Partial<Record<MarketingMessageKey, string>>` against `MarketingMessageKey` imported from `../../locales/en`.
- `[ja.ts:messages]` Constrained at compile time via `as const satisfies Partial<Record<MarketingMessageKey, string>>` against `MarketingMessageKey` imported from `../../locales/en`.

## Side Effects
- None

## Verification
- Run: `pnpm test`
