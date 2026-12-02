# Scripts Shared Library

## Overview
Shared tooling library backing repository CLI scripts for deterministic local SQLite migration reconciliation and qualification, hash-pinned journal/archive/vendor integrity checks, custom-element manifest type portability, ESLint direct-`eval` scope handling, loopback synthetic-preview addressing, and the validation pipeline's inventory, ownership, planning, process/locking, and TAP/NDJSON reporting primitives.

## Interface
- `[component-manifest-types.mjs:portableManifestType]` Exported function `(text, projectRoot)` rewriting TypeScript compiler-emitted absolute `import(...)` type specifiers under `projectRoot` into relative `./...` specifiers.
- `[lint-eval-scope.mjs:default]` Default-exported ESLint rule `{ meta: { type: 'problem', schema: [] }, create(context) }` marking lexical scope variables as used when visible to an unshadowed direct `eval(...)` call.
- `[local-migrations.mjs:readLocalMigrations]` Exported function `(directory)` reading and validating Drizzle SQLite `meta/_journal.json` and `.sql` files with SHA-256 digests.
- `[local-migrations.mjs:migrateLocalDatabase]` Exported function `(database, { migrations, dryRun = false })` reconciling additive and reviewed hash-pinned migrations against a `node:sqlite` database and managing `__forma_local_migrations` receipts (`tag`, `hash`, `journal_when`, `disposition`, `executed_statements`, `skipped_statements`, `recorded_at`).
- `[memory-migration-candidates.mjs:memoryMigrationCandidates]` Exported frozen array of 3 hash-pinned pending SQL candidate descriptors (`memory-benchmark.pending.sql`, `memory-benchmark-native.pending.sql`, `memory-conversation-capture.pending.sql`).
- `[memory-migration-candidates.mjs:prepareMemoryMigrationCandidate]` Exported function `(candidate, sql, migrations)` validating candidate identity and journal absence and normalizing breakpoint-delimited SQL statements.
- `[memory-migration-candidates.mjs:qualifyMemoryMigrationCandidates]` Exported function `()` qualifying all pending Memory SQL candidates against disposable in-memory SQLite databases and returning `{ qualification, hostedQualified, migrationsAssigned, productionApplied, candidates }`.
- `[site-release-archive.py:DigestWriter]` Public class exposing `write(value)`, `digest` (SHA-256), and `size` to stream a normalized tar archive into a digest without writing to disk.
- `[site-release-archive.py:inspect_archive]` Public function `(path)` validating a tar archive without extraction and returning `{ normalizedSha256, normalizedBytes, files }`.
- `[site-release-archive.py:__main__]` CLI entrypoint taking positional archive path `sys.argv[1]` and printing JSON from `inspect_archive` to stdout.
- `[still-migration-journal.mjs:STILL_JOURNAL_TRANSITION]` Exported frozen transition descriptor `{ kind: 'still-action-outcomes-0074', before, after, sql }`.
- `[still-migration-journal.mjs:STILL_USER_SETTINGS_JOURNAL_TRANSITION]` Exported frozen transition descriptor `{ kind: 'still-user-settings-0075', before, after, sql }`.
- `[still-migration-journal.mjs:stillJournalTransitionSqlFiles]` Exported function returning the cumulative fixed SQL filename array (`drizzle/0074_still_action_outcomes.sql`, optionally `drizzle/0075_still_user_settings.sql`) for a reviewed transition.
- `[still-migration-journal.mjs:memoryRepairJournal]` Exported function `(source, addedSql)` validating a Still journal buffer/string against reviewed transitions and returning `{ count: 72, sourceJournalSha256 }`.
- `[still-migration-journal.mjs:verifyStillJournalTransition]` Exported function `({ transition, beforePolicy, afterPolicy, beforeJournal, afterJournal, addedSql })` verifying policy/journal/SQL transition integrity.
- `[synthetic-preview.mjs:syntheticPreviewAddress]` Exported function `(value = process.env.FORMA_SYNTHETIC_PREVIEW_PORT ?? '4186')` returning `{ port, origin: 'http://127.0.0.1:<port>' }`.
- `[validation-inventory.mjs:classificationFingerprint]` Exported function `(root)` computing a SHA-256 fingerprint across `.mjs`/`.js`/`.ts` files under `tests/` and `scripts/`.
- `[validation-inventory.mjs:walk]` Exported function `(root, directory)` recursively returning sorted relative paths of regular files.
- `[validation-inventory.mjs:dependencies]` Exported function `(root, file, seen = new Set())` performing conservative static dependency discovery for a file.
- `[validation-inventory.mjs:classify]` Exported function `(root, file)` classifying a test file into `'browser'`, `'artifact'`, `'runtime'`, or `'source'`.
- `[validation-inventory.mjs:census]` Exported function `(root)` discovering `{ files, configs, commands, entrypoints }` from `tests/`, `playwright*.config.mjs`, `package.json`, `scripts/`, `evals/`, and `build/`.
- `[validation-inventory.mjs:testImports]` Exported function `(root)` using the TypeScript AST to find `tests/**/*.{mjs,ts}` imports/exports referencing `*.test.{mjs,ts}` modules.
- `[validation-inventory.mjs:verifyInventory]` Exported function `(root, registry)` returning registry drift and validation error messages.
- `[validation-ownership.mjs:executionOwnership]` Exported function `(root, current, tests)` deriving per-test `{ owner, lane, command, resource, evidence | configs, prerequisites }` metadata.
- `[validation-ownership.mjs:environmentInputs]` Exported function `(root, current)` scanning `.mjs`/`.ts` test/config/script/eval files for uppercase `process.env` reads.
- `[validation-ownership.mjs:suiteInputs]` Exported function `(root, file)` returning sorted static dependencies for a test suite.
- `[validation-plan.mjs:planValidation]` Exported function `(mode, groups, workers)` returning ordered validation step descriptors (`types`, `lint`, `build`/`require-build`, and Node TAP test lane commands).
- `[validation-plan.mjs:runStages]` Exported async function `(steps, execute)` executing planned stages sequentially.
- `[validation-process.mjs:hash]` Exported function `(value)` computing hex SHA-256.
- `[validation-process.mjs:atomicJSON]` Exported function `(path, value)` atomically writing formatted JSON via temp file and rename.
- `[validation-process.mjs:fingerprint]` Exported function `(root, { tests = false, output = false } = {})` computing a SHA-256 fingerprint of project inputs (with runtime/selected env) or `dist` output.
- `[validation-process.mjs:withLock]` Exported async function `(directory, fn)` running `fn` under an exclusive lock directory.
- `[validation-process.mjs:runProcess]` Exported async function `(command, args, { cwd, log, env, timeoutMs, onFailure })` spawning a child process with log capture, early failure detection, timeout/signal propagation, and `{ code, signal, terminated, firstNegativeMs, elapsedMs }`.
- `[validation-reporter.mjs:default]` Default-exported async generator `report(events)` formatting Node test runner events into NDJSON lines.
- `[vendor-integrity.mjs:verifyVendor]` Exported function `(root)` verifying `src/still/vendor` module membership and SHA-256 closure against `provenance.json` and returning `{ revision, modules }`.

## Invariants
- `[component-manifest-types.mjs:portableManifestType]` Returns input unchanged if it contains no `import(` or has TypeScript `parseDiagnostics`; applies replacements strictly in descending `start` offset order and only for specifiers under normalized `projectRoot + '/'`.
- `[lint-eval-scope.mjs:default]` Marks variables as used only for direct unshadowed `eval(...)` calls and excludes `global` scope.
- `[local-migrations.mjs:readLocalMigrations]` Rejects invalid JSON, non-`sqlite` dialect, non-sequential `idx`, duplicate or invalid tags (`!/^[a-zA-Z0-9_-]+$/u`), invalid `when`, or any mismatch between `.sql` files and journal entries (`migration_journal_invalid`).
- `[local-migrations.mjs:migrateLocalDatabase]` Accepts only additive DDL (`CREATE TABLE`, `CREATE [UNIQUE] INDEX`, `CREATE TRIGGER`, `ALTER TABLE ... ADD [COLUMN]`, advisory `PRAGMA optimize`) plus reviewed hash-pinned non-additive migrations (`0022_output_model3d`, `0051_memory_derivation_split`, `0053_memory_derivation_producers`, `0063_memory_derivation_consumer_parents`); rejects reserved object names (`sqlite_*`, `__forma_local_migrations`, `__drizzle_migrations`), `CREATE TABLE AS`, multi-statement breakpoints, duplicate declarations, double-quoted defaults, `ON CONFLICT`, generated/hidden columns, and unapproved `DEFERRABLE`/`INITIALLY` (`migration_sql_unsupported`).
- `[local-migrations.mjs:migrateLocalDatabase]` Enforces no active caller transaction (`migration_transaction_active`), empty `temp.sqlite_schema`, valid `__forma_local_migrations` table without extra indexes/triggers, receipt/hash parity (`migration_receipt_mismatch`, `migration_hash_mismatch`), and pre-/post-reconciliation schema parity against an in-memory reference DB (`migration_schema_mismatch`); never executes `PRAGMA optimize`; rolls back on `dryRun` or error.
- `[memory-migration-candidates.mjs:prepareMemoryMigrationCandidate]` Rejects unknown candidates, SHA-256 mismatches, candidates already present in `migrations`, or statement-count mismatches (`memory_candidate_unqualified`).
- `[memory-migration-candidates.mjs:qualifyMemoryMigrationCandidates]` Runs strictly on disposable `:memory:` SQLite databases, requiring additive dry-runs to leave `sqlite_schema` empty with no open transaction and requiring `memory-conversation-capture.pending.sql` to match exact baseline/rebuilt schema hashes, `annotation_count` diff, empty `PRAGMA foreign_key_check`/`temp.sqlite_schema`, and zero retained state on rollback (`memory_candidate_unqualified`).
- `[site-release-archive.py:inspect_archive]` Rejects duplicate, empty, unnormalized, backslash, leading-slash, `..`, or non-`dist/...` paths; caps entries at 10,000; forbids `.git`, `node_modules`, `.env*`, `.dev.vars*`, and `*.pending.sql`; permits only regular files (`<= 256 MiB` each, `<= 512 MiB` total) and directories; streams deterministic sorted PAX tar with mode `0o644` (`ValueError`).
- `[still-migration-journal.mjs:stillJournalTransitionSqlFiles]` Requires `transition` to deep-strict-equal `STILL_JOURNAL_TRANSITION` or `STILL_USER_SETTINGS_JOURNAL_TRANSITION`.
- `[still-migration-journal.mjs:memoryRepairJournal]` Requires exact source journal SHA-256 (`before` or reviewed `after`), exact entry count (`73`/`74`), and exact SHA-256 digests for added SQL files and stripped prefix journals.
- `[still-migration-journal.mjs:verifyStillJournalTransition]` Requires reviewed transition, exact `beforeJournal`/`afterJournal` SHA-256 digests, matching policy `sourceJournalSha256`, byte-for-byte policy equality outside the single digest replacement, and passing `memoryRepairJournal`.
- `[synthetic-preview.mjs:syntheticPreviewAddress]` Requires an all-digit integer port in `1024..65535` and always binds to loopback `http://127.0.0.1:<port>`.
- `[validation-inventory.mjs:dependencies]` Prevents cycles via `seen`, ignores paths escaping `root + '/'`, and recurses only into `tests/` and `scripts/` JS/TS/MJS files.
- `[validation-inventory.mjs:classify]` Enforces lane precedence `browser` -> `artifact` -> `runtime` -> `source`.
- `[validation-inventory.mjs:verifyInventory]` Reports stale `classificationInput` fingerprint, unexempted `*.test.{mjs,ts}` imports, unregistered/removed tests/configs/entrypoints/scripts, missing execution `owner`/`command`, missing browser config refs, and lanes outside `['source', 'runtime', 'artifact', 'browser']`.
- `[validation-ownership.mjs:executionOwnership]` Excludes `playwright.validation.config.mjs` from ownership matching and throws `Error('Unowned browser test: ...')` if any browser `.spec.mjs` lacks a matching Playwright config.
- `[validation-plan.mjs:planValidation]` Orders `types` and `lint` before test lanes for `'check'`/`'test'`/`'fast'`, inserts `build` (or `require-build` for `'node'`) before `'artifact'` groups, and sets `--test-timeout=60000` for `'source'` vs `180000` for other lanes.
- `[validation-plan.mjs:runStages]` Runs stages strictly sequentially, halting on the first rejection.
- `[validation-process.mjs:withLock]` Enforces mutual exclusion via atomic `mkdirSync(directory)`, throws `Validation resource in use` on `EEXIST`, and removes its lock in `finally`.
- `[validation-process.mjs:runProcess]` Emits early failure notification at most once on unquoted TAP `not ok ` or non-comment `error TS\d+:`; escalates `SIGTERM` to `SIGKILL` after 5000ms; returns `code: 1` when `terminated` is true.
- `[validation-reporter.mjs:default]` Emits NDJSON records only for `test:pass` and `test:fail` events and marks suite parents (`parent: true`).
- `[vendor-integrity.mjs:verifyVendor]` Requires `src/still/vendor` `.js`/`.ts` file list/count and combined SHA-256 closure (with `tokens/default.css`) to match `provenance.json`.

## Side Effects
- `[lint-eval-scope.mjs:default]` Mutates ESLint scope analysis via `context.sourceCode.markVariableAsUsed`.
- `[local-migrations.mjs:readLocalMigrations]` Reads `meta/_journal.json`, directory entries, and `.sql` files from disk.
- `[local-migrations.mjs:migrateLocalDatabase]` Opens/closes two in-memory `DatabaseSync(':memory:')` instances and runs transactions, DDL/PRAGMAs, and `__forma_local_migrations` writes on caller's `database` (rolled back when `dryRun: true`).
- `[memory-migration-candidates.mjs:qualifyMemoryMigrationCandidates]` Reads `drizzle/` and `db/*.pending.sql` from disk and runs/rolls back SQL on disposable `:memory:` SQLite databases.
- `[site-release-archive.py:inspect_archive]` Reads tar archives from disk without extracting; `[site-release-archive.py:__main__]` reads `sys.argv[1]` and prints JSON to stdout.
- `[synthetic-preview.mjs:syntheticPreviewAddress]` Reads `process.env.FORMA_SYNTHETIC_PREVIEW_PORT` when `value` is omitted.
- `[validation-inventory.mjs:walk,classificationFingerprint,dependencies,classify,census,testImports,verifyInventory]` Reads directory trees and source/config/manifest files under `root`.
- `[validation-ownership.mjs:executionOwnership,environmentInputs,suiteInputs]` Reads Playwright configs and `.mjs`/`.ts` files under `tests/`, `scripts/`, and `evals/`.
- `[validation-process.mjs:atomicJSON]` Creates directories, writes a UUID `.tmp` file, and atomically renames it into place.
- `[validation-process.mjs:fingerprint]` Reads project/`dist` files and `process.env`/`process.version`/`process.platform`/`process.arch`.
- `[validation-process.mjs:withLock]` Creates lock directory and `owner.json` and removes the lock directory recursively in `finally`.
- `[validation-process.mjs:runProcess]` Creates log streams, spawns child processes, registers/removes `SIGINT`/`SIGTERM` handlers, sends `SIGTERM`/`SIGKILL` on timeout/abort, and prints trailing failure bytes to `stderr`.
- `[vendor-integrity.mjs:verifyVendor]` Reads `src/still/vendor/provenance.json`, vendored `.js`/`.ts` files, and `src/still/vendor/tokens/default.css`.

## Verification
- Run: `pnpm test`
