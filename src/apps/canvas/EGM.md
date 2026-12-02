# Canvas Application Entry

## Overview
Canvas application route loader and root custom element dispatching between projects, library, and canvas surface views.

## Interface
- `[entry.ts:loadCanvasRoute]` Exported async route loader `(path: string) => Promise<unknown>` dynamically importing `../../components/forma-projects`, `../../components/forma-library`, or `../../canvas/canvas-application`.
- `[entry.ts:FormaCanvasApplication]` Exported `FormaElement` subclass registered as `<forma-canvas-application>` rendering `<forma-projects>`, `<forma-library>`, or `<forma-canvas-surface>`.

## Invariants
- `[entry.ts:loadCanvasRoute]` Normalizes `path` with `routePathname(path)`; matches `/canvas/projects` (exact or `/canvas/projects/` prefix) and `/canvas/library` (exact or `/canvas/library/` prefix), falling back to `../../canvas/canvas-application`.
- `[entry.ts:FormaCanvasApplication.render]` Mirrors identical pathname dispatch against `routePathname(this.store.route.get())`, falling back to `<forma-canvas-surface>`.
- `[entry.ts:customElements.define]` Guards registration with `!customElements.get("forma-canvas-application")`.

## Side Effects
- `[entry.ts:customElements.define]` Registers custom element `"forma-canvas-application"` on module evaluation if not already defined.
- `[entry.ts:loadCanvasRoute]` Dynamically imports route component modules.

## Verification
- Run: `pnpm test`
