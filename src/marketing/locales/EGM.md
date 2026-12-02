# Marketing Locales

## Overview
Base localized message catalogs (English, Arabic, French, Japanese) for the marketing site, defining the canonical 225-key message schema for the default "The Quiet Coast" showcase, audio-permission disclosures, interactive demo, and preview modals.

## Interface
- `[en.ts:messages]` Named and default export (`as const`) providing the canonical 225-entry English marketing string catalog.
- `[en.ts:MarketingMessageKey]` Exported string-literal union type (`keyof typeof messages`) defining all valid marketing message keys.
- `[ar.ts:messages]` Default export (`Record<MarketingMessageKey, string>`) providing the 225-entry Arabic localization catalog.
- `[fr.ts:messages]` Default export (`Record<MarketingMessageKey, string>`) providing the 225-entry French localization catalog.
- `[ja.ts:messages]` Default export (`Record<MarketingMessageKey, string>`) providing the 225-entry Japanese localization catalog.

## Invariants
- `[en.ts:MarketingMessageKey]` Canonical key union is derived strictly from `[en.ts:messages]` (`as const`), making English the compile-time source of truth for marketing keys.
- `[ar.ts:messages]` Typed as `Record<MarketingMessageKey, string>`, enforcing complete 225-key compile-time parity with `[en.ts:MarketingMessageKey]`.
- `[fr.ts:messages]` Typed as `Record<MarketingMessageKey, string>`, enforcing complete 225-key compile-time parity with `[en.ts:MarketingMessageKey]`.
- `[ja.ts:messages]` Typed as `Record<MarketingMessageKey, string>`, enforcing complete 225-key compile-time parity with `[en.ts:MarketingMessageKey]`.
- `[en.ts:messages]` Parameterized message keys preserve exact interpolation placeholders across `[ar.ts:messages]`, `[fr.ts:messages]`, and `[ja.ts:messages]`: `{language}` in `languageChanged`; `{current}` and `{total}` in `previewPageStatus`, `previewSlideStatus`, `previewFrameStatus`, and `imageViewerStatus`; and `{label}` in `imageViewerOpen`.

## Side Effects
- None

## Verification
- Run: `pnpm test`
