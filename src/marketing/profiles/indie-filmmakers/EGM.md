# Marketing Profile: Indie Filmmakers

## Overview
Localized marketing copy override dictionaries (Arabic, English, French, Japanese) for the independent filmmakers audience profile centered on the fictional short film project "The Last Light on Mercer".

## Interface
- `[ar.ts:default]` Default export `messages`: readonly 167-key Arabic (`ar`) override dictionary for `Partial<Record<MarketingMessageKey, string>>` covering hero, context demo, seven creative formats, process, small-crew team, trust/spending controls (`trustSpending`), proof section, and full story/scene/pitch/storyboard previews (including `previewNavigationLabel`).
- `[en.ts:default]` Default export `messages`: readonly 167-key English (`en`) override dictionary for `Partial<Record<MarketingMessageKey, string>>` for the independent filmmakers profile.
- `[fr.ts:default]` Default export `messages`: readonly 167-key French (`fr`) override dictionary for `Partial<Record<MarketingMessageKey, string>>` for the independent filmmakers profile.
- `[ja.ts:default]` Default export `messages`: readonly 167-key Japanese (`ja`) override dictionary for `Partial<Record<MarketingMessageKey, string>>` for the independent filmmakers profile.

## Invariants
- `[ar.ts:messages]` Constrained at compile time via `as const satisfies Partial<Record<MarketingMessageKey, string>>` against `MarketingMessageKey` imported from `../../locales/en`; uses Unicode bidi isolate characters (`\u2068`/`\u2069`) around embedded Latin identifiers (`Forma`, `Mercer`, `June`).
- `[en.ts:messages]` Constrained at compile time via `as const satisfies Partial<Record<MarketingMessageKey, string>>` against `MarketingMessageKey` imported from `../../locales/en`; shares the exact same 167 override keys across `ar.ts`, `en.ts`, `fr.ts`, and `ja.ts`.
- `[fr.ts:messages]` Constrained at compile time via `as const satisfies Partial<Record<MarketingMessageKey, string>>` against `MarketingMessageKey` imported from `../../locales/en`.
- `[ja.ts:messages]` Constrained at compile time via `as const satisfies Partial<Record<MarketingMessageKey, string>>` against `MarketingMessageKey` imported from `../../locales/en`.

## Side Effects
- None

## Verification
- Run: `pnpm test`
