# Example D1 Database Schema

## Overview
Declarative Drizzle SQLite/D1 schema defining the example `notes` table used by the D1 example route handler.

## Interface
- `[schema.ts:notes]` Exported Drizzle `sqliteTable("notes", { id, title, content, createdAt })` defining table `notes` with columns `id` (integer primary key autoincrement), `title` (text not null), `content` (text not null default `""`), and `created_at` / `createdAt` (text not null default `CURRENT_TIMESTAMP`).

## Invariants
- `[schema.ts:notes]` Enforces SQLite column constraints: auto-incrementing integer primary key `id`, `NOT NULL` `title`, `NOT NULL` `content` defaulting to `""`, and `NOT NULL` `created_at` defaulting to `CURRENT_TIMESTAMP`.

## Side Effects
- None

## Verification
- Run: `pnpm test`
