# Public Share Application Entry

## Overview
Isolated exact-token public guest share root custom element rendering a skip link, locale picker, and either selected-output or standard shared view.

## Interface
- `[entry.ts:FormaPublicShare]` Exported `FormaPresentationalElement` subclass registered as `<forma-public-share>` rendering a skip link, `<forma-ui-language-picker>`, and either `<forma-selected-output-shared-view .token=${token}>` or `<forma-shared-view .token=${token}>`.

## Invariants
- `[entry.ts:FormaPublicShare]` Extends `FormaPresentationalElement` (not `FormaElement`) and does not import application store, account state, authenticated chrome, or telemetry.
- `[entry.ts:FormaPublicShare.render]` Selects `<forma-selected-output-shared-view>` when `isSelectedOutputSharePagePath(location.pathname)` is `true` using `selectedOutputSharePageToken(rawPath)`; otherwise strips trailing slashes from `location.pathname` and decodes the suffix after `"/share/"` via `decodeURIComponent` (or `""` if not under `/share/`) for `<forma-shared-view>`.
- `[entry.ts:customElements.define]` Guards registration with `!customElements.get("forma-public-share")`.

## Side Effects
- `[entry.ts:import]` Side-effect imports `../../components/design-system/language-picker`, `../../components/forma-shared-view`, and `../../components/forma-selected-output-shared-view` on module load.
- `[entry.ts:customElements.define]` Registers custom element `"forma-public-share"` on module evaluation if not already defined.
- `[entry.ts:FormaPublicShare.render]` Handles `@forma-change` from `<forma-ui-language-picker>` by invoking `await setFormaLocale(event.detail.value)` and `this.requestUpdate()`.

## Verification
- Run: `pnpm test`
