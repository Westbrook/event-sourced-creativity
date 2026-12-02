# Marketing Profile: Hollywood Filmmakers

## Overview
Localized audience-profile override catalogs (English, Arabic, French, Japanese) tailoring the marketing site for film studios and production teams around the fictional "The Glass Meridian" alpine feature project.

## Interface
- `[en.ts:messages]` Default export (`as const satisfies Partial<Record<MarketingMessageKey, string>>`) providing 165 English profile-specific message overrides.
- `[ar.ts:messages]` Default export (`as const satisfies Partial<Record<MarketingMessageKey, string>>`) providing 165 Arabic profile-specific message overrides.
- `[fr.ts:messages]` Default export (`as const satisfies Partial<Record<MarketingMessageKey, string>>`) providing 165 French profile-specific message overrides.
- `[ja.ts:messages]` Default export (`as const satisfies Partial<Record<MarketingMessageKey, string>>`) providing 165 Japanese profile-specific message overrides.

## Invariants
- `[en.ts:messages]` Constrained via `as const satisfies Partial<Record<MarketingMessageKey, string>>` against `../../locales/en` (`MarketingMessageKey`), rejecting unknown keys at compile time while preserving literal types.
- `[ar.ts:messages]` Constrained via `as const satisfies Partial<Record<MarketingMessageKey, string>>` and maintains exact 165-key alignment with `[en.ts:messages]`, `[fr.ts:messages]`, and `[ja.ts:messages]`, omitting shared UI chrome/control/trust-detail keys so consumers fall back to base locales.
- `[fr.ts:messages]` Constrained via `as const satisfies Partial<Record<MarketingMessageKey, string>>` with the same 165 override keys as `[en.ts:messages]`.
- `[ja.ts:messages]` Constrained via `as const satisfies Partial<Record<MarketingMessageKey, string>>` with the same 165 override keys as `[en.ts:messages]`.
- `[ar.ts:messages]` Wraps embedded Latin proper nouns and numeric tokens (e.g., `Forma`, `North Gate`, `South Footpath`, `Calder Basin`, `Unit A`, `mile 7.4`, `05:10`, `Rhea Sol`) in Unicode bidi isolate characters (`U+2068`/`U+2069`) within RTL copy.

## Side Effects
- None

## Verification
- Run: `pnpm test`
