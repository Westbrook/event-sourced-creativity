# Laboratory Application Entry

## Overview
Laboratory application route loader and root custom element routing focal-point, image-adapter, design-system, and admin-events lab views.

## Interface
- `[entry.ts:loadLaboratoryRoute]` Exported async route loader `(path: string) => Promise<unknown>` dynamically importing `../../components/forma-focal-point-lab`, `../../components/forma-image-adapter-lab`, `../../components/forma-design-system-lab`, or `../../components/forma-admin-events`.
- `[entry.ts:FormaLaboratoryApplication]` Exported `FormaElement` subclass registered as `<forma-laboratory-application>` rendering `<forma-focal-point-lab>`, `<forma-image-adapter-lab>`, `<forma-design-system-lab>`, or `<forma-admin-events>`.

## Invariants
- `[entry.ts:isFocalRoute]` Exact normalized pathname match for `/laboratory/focal-points` or `/system/focal-points`.
- `[entry.ts:isAdapterRoute]` Exact normalized pathname match for `/laboratory/image-adapters`.
- `[entry.ts:isDesignSystemRoute]` Exact normalized pathname match for `/laboratory/design-system`.
- `[entry.ts:loadLaboratoryRoute]` Uses `routePathname(path)` with fallback to `../../components/forma-admin-events` when none of the three predicates match.
- `[entry.ts:FormaLaboratoryApplication.render]` Mirrors the same route predicates against `routePathname(this.store.route.get())` with fallback to `<forma-admin-events>`.
- `[entry.ts:customElements.define]` Guards registration with `!customElements.get("forma-laboratory-application")`.

## Side Effects
- `[entry.ts:customElements.define]` Registers custom element `"forma-laboratory-application"` on module evaluation if not already defined.
- `[entry.ts:loadLaboratoryRoute]` Dynamically imports lab component modules.

## Verification
- Run: `pnpm test`
