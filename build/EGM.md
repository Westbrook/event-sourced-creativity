# Build & Sites Packaging

## Overview
Build and Cloudflare Sites packaging utilities that clean the `dist` directory, enforce a hash-pinned migration release allowlist (`memory-migration-release.json`), and provide the `sites` Vite build plugin that packages `.openai` hosting metadata, verified release migrations, and per-route static HTML entry points with isolated surface preloads and session/route prefetch scripts.

## Interface
- `[clean-dist.mjs:top-level]` Executable ESM script (no exports, no CLI flags) that removes `<cwd>/dist`.
- `[release-migrations.ts:MigrationReleasePolicy]` Exported TypeScript type `{ version: 1; mode: string; baselineCommit: string; baselineVersion: number; sourceJournalSha256: string; baselineJournal: string; files: { path: string; sha256: string }[] }`.
- `[release-migrations.ts:releaseMigrationPolicy]` Exported async function `(root: string): Promise<MigrationReleasePolicy>` loading and validating `build/memory-migration-release.json` against `drizzle/meta/_journal.json` and source SQL files.
- `[release-migrations.ts:copyReleaseMigrations]` Exported async function `(root: string, destination: string)` writing policy-approved SQL migrations and `baselineJournal` to `destination` and verifying the resulting directory.
- `[release-migrations.ts:verifyReleaseMigrations]` Exported async function `(root: string, destination: string)` auditing `destination` against the release policy and returning `{ mode, baselineCommit, baselineVersion, migrations, sourceJournalSha256 }`.
- `[memory-migration-release.json:policy]` JSON manifest (`version: 1`, `mode: "hold-unqualified-memory-migrations"`, `baselineCommit`, `baselineVersion: 494`, `sourceJournalSha256`, `baselineJournal` containing 41 SQLite Drizzle journal entries `0000_lively_owl` through `0044_still_history_cache`, and 41 `{ path, sha256 }` hashes) gating deployment-artifact migrations while keeping candidate SQL untouched in source.
- `[sites-vite-plugin.ts:SITE_ROUTE_ENTRIES]` Re-exported route table from `../src/platform/applications`.
- `[sites-vite-plugin.ts:sites]` Exported Vite plugin factory `(): Plugin` (`name: "sites"`, `apply: "build"`) implementing `configResolved` and `closeBundle` hooks.

## Invariants
- `[release-migrations.ts:releaseMigrationPolicy]` Throws `Error('migration_release_unqualified')` unless `policy.version === 1`, `policy.mode === 'hold-unqualified-memory-migrations'`, `baselineCommit` matches `/^[0-9a-f]{40}$/`, `Number.isSafeInteger(policy.baselineVersion)`, and `policy.files` is non-empty.
- `[release-migrations.ts:releaseMigrationPolicy]` Throws `Error('migration_release_unqualified')` unless SHA-256 of `drizzle/meta/_journal.json` equals `policy.sourceJournalSha256`, `baselineJournal.entries` matches the exact prefix of current journal entries, and `policy.files.length === baseline.entries.length`.
- `[release-migrations.ts:releaseMigrationPolicy]` Throws `Error('migration_release_unqualified')` unless every `file.path` matches `/^[a-zA-Z0-9_]+\.sql$/` and equals `baseline.entries[index].tag + '.sql'`, `file.sha256` matches `/^[0-9a-f]{64}$/`, and `drizzle/<file.path>` is a regular file (`lstat().isFile()`) whose SHA-256 matches `file.sha256`.
- `[release-migrations.ts:copyReleaseMigrations]` Re-verifies the SHA-256 of each read SQL file before writing and executes `verifyReleaseMigrations(root, destination)` before returning.
- `[release-migrations.ts:verifyReleaseMigrations]` Throws `Error('migration_release_unqualified')` if `destination` contains any subdirectory other than `meta`, any non-regular file, any unexpected or missing file (`seen.length !== expected.size`), or any SHA-256 mismatch against `policy.files` or `meta/_journal.json`.
- `[sites-vite-plugin.ts:routeSurfaceModule]` Throws `Error('No isolated production surface was declared for <path>.')` if a route in `SITE_ROUTE_ENTRIES` lacks a mapped production surface module.
- `[sites-vite-plugin.ts:writeRouteEntries]` Throws `Error('No production chunk was generated for <path> (<module>).')` if an entry module (with `/share` overridden to `src/apps/public-share/entry.ts`) is missing from `dist/client/.vite/manifest.json`, and throws `Error('No production surface was generated for <path> (<surfaceModule>).')` if its declared surface chunk is missing.
- `[sites-vite-plugin.ts:writeRouteEntries]` Returns early if `dist/client/index.html` is absent; HTML-escapes attributes (`&`, `"`, `<`, `>`); omits session prefetch on `/share` and swaps `<forma-shell></forma-shell>` to `<forma-public-share></forma-public-share>` for `/share` or `<forma-platform-shell></forma-platform-shell>` for `operations`/`product`/`knowledge`/`engineering`; generated route-prefetch script suppresses prefetch when `user?.impersonation` is truthy, when required capabilities are missing, or when `url === "/api/replay-sessions"` and `user?.user?.role !== "admin"`.
- `[sites-vite-plugin.ts:exists]` Treats only `ENOENT` as `false` and rethrows all other filesystem access errors.

## Side Effects
- `[clean-dist.mjs:top-level]` Recursively deletes `resolve(process.cwd(), "dist")` with `{ recursive: true, force: true }`.
- `[release-migrations.ts:releaseMigrationPolicy]` Reads `build/memory-migration-release.json`, `drizzle/meta/_journal.json`, and `lstat`s/reads all SQL files listed in `policy.files` under `drizzle/`.
- `[release-migrations.ts:copyReleaseMigrations]` Recursively deletes `destination`, creates `<destination>/meta`, writes verified SQL migration files and `<destination>/meta/_journal.json`, and reads back `destination` via `verifyReleaseMigrations`.
- `[release-migrations.ts:verifyReleaseMigrations]` Reads policy/source files and recursively walks (`readdir`) and reads every file in `destination`.
- `[sites-vite-plugin.ts:sites]` In `closeBundle()`, deletes and recreates `dist/.openai`, copies `.openai/hosting.json` (if present) into `dist/.openai/hosting.json`, copies verified migrations from `drizzle/` (if present) into `dist/.openai/drizzle`, and invokes `writeRouteEntries(root)`.
- `[sites-vite-plugin.ts:writeRouteEntries]` Reads `dist/client/index.html` and `dist/client/.vite/manifest.json`; overwrites `dist/client/index.html` for `/` and writes both `dist/client/<relativePath>/index.html` and `dist/client/<relativePath>.html` (creating parent directories recursively) for all other routes in `SITE_ROUTE_ENTRIES`.

## Verification
- Run: `pnpm test`
