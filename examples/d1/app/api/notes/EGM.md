# Example D1 Notes API Route

## Overview
Example Drizzle/D1 HTTP route handler providing `GET` and `POST` JSON endpoints to query and insert records in the example `notes` table.

## Interface
- `[route.ts:GET]` Exported async handler `()` returning HTTP 200 JSON `{ notes: rows }` (latest 20 notes ordered by `desc(notes.createdAt), desc(notes.id)`) or HTTP 500 JSON `{ error: string }`.
- `[route.ts:POST]` Exported async handler `(request: Request)` accepting JSON `{ title?: string; content?: string }`, inserting into `notes`, and returning HTTP 201 JSON `{ note }`, HTTP 400 JSON `{ error: "title is required" }`, or HTTP 500 JSON `{ error: string }`.

## Invariants
- `[route.ts:GET]` Enforces a hard limit of 20 rows ordered by `desc(notes.createdAt), desc(notes.id)`.
- `[route.ts:POST]` Trims `title` and `content` (defaulting omitted values to `""`) and rejects empty or whitespace-only `title` with HTTP 400 `{ error: "title is required" }`.
- `[route.ts:toRouteErrorMessage]` Maps errors whose `message` or `cause.message` contains `"no such table"` or `'from "notes"'` to a missing-table migration hint; non-`Error` throws default to `"Unexpected error"`.

## Side Effects
- `[route.ts:GET]` Obtains a Drizzle DB connection via `getDb()` and executes a `SELECT` query on the `notes` table.
- `[route.ts:POST]` Consumes the HTTP request JSON body, obtains a Drizzle DB connection via `getDb()`, and executes an `INSERT ... RETURNING` write on the `notes` table.

## Verification
- Run: `pnpm test`
