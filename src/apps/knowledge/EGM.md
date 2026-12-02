# Knowledge Application

## Overview
Design & Knowledge application entry and localized public landing-page catalog renderer for four fictional audience profiles.

## Interface
- `[entry.ts:loadKnowledgeRoute]` Exported async route loader `(path: string) => Promise<unknown>` loading `./landing-pages`, `../../components/forma-focal-point-lab`, `../../components/forma-design-system-lab`, and `../../components/design-system/component-catalog` depending on `path`.
- `[entry.ts:FormaKnowledgeApplication]` Exported `FormaPresentationalElement` subclass registered as `<forma-knowledge-application>` rendering landing pages, `<forma-focal-point-lab>`, or `<forma-design-system-lab .view=${view}>` with an optional focal-point comparison section.
- `[landing-pages.ts:renderKnowledgeLandingPages]` Exported function `(i18n: FormaLocaleController) => TemplateResult` rendering `<forma-ui-card>` entries for four marketing profiles with per-locale navigation links across `FORMA_SUPPORTED_LOCALES`.

## Invariants
- `[entry.ts:loadKnowledgeRoute]` Strips trailing slashes to match `/knowledge/landing-pages`; matches `endsWith("/focal-points")` for focal-point lab; loads `component-catalog` alongside `design-system-lab` only for `/knowledge`, `/knowledge/design-system*`, or `/laboratory/design-system`.
- `[entry.ts:FormaKnowledgeApplication.render]` Returns `nothing` for `/knowledge/landing-pages` if `renderLandingPageCatalog` has not been loaded; computes `view` as `"patterns"` (`/knowledge/patterns*` or `*/focal-points`), `"guidance"` (`/knowledge/guidance*`), or `"components"`; renders the focal-point link section only when `view === "patterns"` and `platformSession.get()?.capabilities.includes("design.catalog.read")`.
- `[entry.ts:FormaKnowledgeApplication.#openFocal]` Intercepts click navigation only on unmodified primary-button events (`!defaultPrevented`, `button === 0`, no meta/ctrl/shift/alt) for anchors with `href === "/knowledge/focal-points"`, no `download` attribute, `target` absent or `"_self"`, and a parent `<forma-platform-shell>`.
- `[landing-pages.ts:openLandingLocale]` Intercepts click navigation only on unmodified primary-button events where anchor `href === path`, no `download` attribute, `target` absent or `"_self"`, and ancestor `<forma-knowledge-application>` and `<forma-platform-shell>` elements exist.
- `[landing-pages.ts:landingPages]` Constrains catalog entries via `as const satisfies` to four static fictional audience profiles (`overview`/`generic`, `hollywood`/`hollywood-filmmakers`, `marketers`/`marketers`, `indie`/`indie-filmmakers`) with static poster paths and no private creator data.
- `[entry.ts:customElements.define]` Guards registration with `!customElements.get("forma-knowledge-application")`.

## Side Effects
- `[entry.ts:customElements.define]` Registers custom element `"forma-knowledge-application"` on module evaluation.
- `[entry.ts:loadKnowledgeRoute]` Dynamically imports route modules and mutates module-level `renderLandingPageCatalog` cache when loading `./landing-pages`.
- `[entry.ts:FormaKnowledgeApplication.#openFocal]` Calls `event.preventDefault()` and `host.navigateFrom(this, "/knowledge/focal-points")` on ancestor `<forma-platform-shell>`.
- `[landing-pages.ts:openLandingLocale]` Calls `event.preventDefault()` and `host.navigateFrom(origin, path)` on ancestor `<forma-platform-shell>`.
- `[landing-pages.ts:import]` Side-effect imports `../../components/design-system/layout` and `./landing-pages.css` on module load.

## Verification
- Run: `pnpm test`
