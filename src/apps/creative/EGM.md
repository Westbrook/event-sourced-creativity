# Creative Application Entry

## Overview
Creative application route loader and root custom element routing experience host, retained make routes, document views, project/studio views, settings, and workspace fallback.

## Interface
- `[entry.ts:loadCreativeRoute]` Exported async route loader `(path: string) => Promise<unknown>` dynamically importing experience-host, retained-short-story (`/make/short-story`, `/make/scene`, `/make/slides`, `/make/storyboard`, `/make/model3d`, `/make/audio`, `/make/video`), selected-output/standard share views, projects, studio project contents, document-view modules (`board`, `guided`, `layers`, `adaptive`, `editor`, `chat`), activity, deliver, library, sessions, scout, memory, workspace/account settings, or workspace fallback.
- `[entry.ts:FormaCreativeApplication]` Exported `FormaElement` subclass registered as `<forma-creative-application>` rendering the matched view custom element from `this.store.route.get()`.

## Invariants
- `[entry.ts:loadCreativeRoute]` Evaluates `hasExperienceHostSelector(path)` before pathname and `documentViewFromRoute(path)` dispatch; checks `isSelectedOutputSharePagePath(pathname)` before `/share` prefix and `/settings/workspaces` before `/settings`; falls back to `../../components/forma-workspace`.
- `[entry.ts:FormaCreativeApplication.render]` Evaluates `hasExperienceHostSelector(path)` first; maps `documentView` values `board` (`<forma-context-board>`), `guided` (`<forma-guided-brief>`), `layers` (`<forma-reality-layers>`), `adaptive` (`<forma-adaptive-path>`), `editor` (`<forma-creative-editor>`), `chat` (`<forma-chat-studio>`); matches `/settings/workspaces` before `/settings`; falls back to `<forma-workspace>` (does not branch on share routes in render).
- `[entry.ts:customElements.define]` Guards registration with `!customElements.get("forma-creative-application")`.

## Side Effects
- `[entry.ts:customElements.define]` Registers custom element `"forma-creative-application"` on module evaluation if not already defined.
- `[entry.ts:loadCreativeRoute]` Dynamically imports route component modules.

## Verification
- Run: `pnpm test`
