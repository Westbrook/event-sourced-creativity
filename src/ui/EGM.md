# UI Helpers

## Overview
Native modal dialog prompt asking the user whether an edit to a shared idea applies to all documents or forks a new copy.

## Interface
- `[shared-idea-choice.ts:IdeaEditCanceled]` Exported `Error` subclass with message `"Edit canceled. Your draft is still here."`.
- `[shared-idea-choice.ts:chooseSharedIdeaEdit]` Exported function `(titles: string[], documentTitle: string, current: () => boolean, translate?: (s: string) => string) => Promise<"all" | "new">`.

## Invariants
- `[shared-idea-choice.ts:chooseSharedIdeaEdit]` Rejects immediately with `IdeaEditCanceled` if a `dialog.shared-idea-choice[open]` element is already open in `document`.
- `[shared-idea-choice.ts:chooseSharedIdeaEdit]` Enforces single settlement via `settled` flag; resolves only if the user picks `"all"` or `"new"` AND `current()` is truthy; rejects with `IdeaEditCanceled` on Cancel click, dialog `cancel`/Escape event, or when `current()` becomes `false`.

## Side Effects
- `[shared-idea-choice.ts:chooseSharedIdeaEdit]` Creates and appends a styled `<dialog class="shared-idea-choice">` to `document.body`, calls `dialog.showModal()`, focuses the first action button, binds button `click` and dialog `cancel` listeners, polls `current()` every 250 ms via `setInterval` (cleared on settlement), closes and removes the dialog on finish, and restores focus to the previously active `HTMLElement` if still connected.

## Verification
- Run: `pnpm test`
