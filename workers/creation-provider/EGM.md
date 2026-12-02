# Creation Provider Worker (`workers/creation-provider`)

## Overview
Deployment entrypoint and example Wrangler configuration for the `still-creation-provider` Cloudflare Worker. Local code delegates all runtime handling to the shared `../../worker/creation-provider-service.ts` implementation.

## Interface
- `[index.ts:default]` — Re-exports the default Cloudflare Worker handler from `../../worker/creation-provider-service.ts` (`{ fetch: handleCreationProvider, scheduled }`).
- `[wrangler.example.jsonc:name]` — Worker name `"still-creation-provider"`, `main: "index.ts"`, `compatibility_date: "2026-09-23"`.
- `[wrangler.example.jsonc:workers_dev]` — Public ingress disabled in example config: `workers_dev: false`, `preview_urls: false`, `routes: []`.
- `[wrangler.example.jsonc:ai]` — Workers AI binding `"AI"`.
- `[wrangler.example.jsonc:vectorize]` — Vectorize binding `"VECTORS"` with placeholder `index_name: "REPLACE_WITH_QUALIFIED_1024D_COSINE_INDEX"`.
- `[wrangler.example.jsonc:d1_databases]` — D1 binding `"STATE"` (`database_name: "still-creation-provider-state"`, placeholder `database_id: "REPLACE_WITH_PROVISIONED_DATABASE_ID"`).
- `[wrangler.example.jsonc:vars.CREATION_PROVIDER_ENABLED]` — Default environment vars: `CREATION_PROVIDER_ENABLED: "false"`, `CREATION_PROVIDER_CUSTODIES: "[]"`, `CREATION_EMBEDDING_MODEL: "@cf/baai/bge-large-en-v1.5"`, `CREATION_EMBEDDING_VERSION: "bge-large-en-v1.5-mean-v1"`, `CREATION_ORGANIZER_MODEL: "@cf/meta/llama-3.3-70b-instruct-fp8-fast"`, `CREATION_ORGANIZER_VERSION: "llama-3.3-70b-still-v19-1"`.

## Invariants
- None

## Side Effects
- None

## Verification
- Run: `pnpm test`
