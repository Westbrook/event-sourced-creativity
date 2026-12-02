# Standalone Cloudflare Deployment & Auth Cutover

*   **Author:** Westbrook Johnson
*   **Status:** Proposed
*   **Date:** 2026-12-02

--------------------------------------------------------------------------------

## Overview

Forma (`forma-creative-studio`) currently deploys through OpenAI/ChatGPT Sites, which wraps a Cloudflare Workers + D1 + R2 runtime behind Sites-specific packaging (`.openai/hosting.json`, `dist/.openai/`, a pinned 41-migration release hold) and edge-injected user identity headers (`oai-authenticated-user-*`). This design specifies moving Forma off OpenAI Sites onto a clean, standalone **Cloudflare Workers Paid** deployment with **WorkOS AuthKit** (hosted OIDC redirect) for user authentication, zero data migration from OpenAI Sites, a 3-ring activation plan for dormant Cloudflare-native capabilities, and closure of **`DG-001`** (independent background runtime qualification).

## The Problem

Forma's existing backend and schema already target Cloudflare Workers, D1/SQLite, R2, Queues, Workers AI, and Vectorize, yet OpenAI Sites imposes four operational constraints that block further product delivery:

1. **Frozen migration and packaging hold:** Production builds are locked to a 41-migration allowlist (`build/memory-migration-release.json`) and `.openai/` packaging (`build/sites-vite-plugin.ts`), blocking deployment of migrations `0045`–`0075` and new additive schema changes.
2. **No owned independent background runtime:** OpenAI Sites does not expose configurable Cloudflare Queues, Cron Triggers, Workers AI, or Vectorize bindings, keeping background retention sweeps, ordinary image queuing, native Memory derivation, Still semantic search, and durable generation (`DG-001`) inactive.
3. **Host-coupled identity with no standalone sign-in path:** Forma trusts edge-injected `oai-authenticated-user-*` headers (`worker/principal-request-core.ts` and 10+ downstream modules) and has no standalone login, logout, or invite-redemption flow. Leaving those headers trusted on a public Cloudflare Worker would allow forged-header account takeover, while removing them without a replacement locks out every user and breaks retained-output custody checks.
4. **No path from invite-only cohort to public sign-in:** Invite-only access currently depends on host-level workspace access rather than an application-controlled admission gate that can later open to public users without migrating user identities.

The proposed solution migrates Forma to a standalone 3-Worker Cloudflare Paid deployment (`forma-app`, `forma-ordinary-image-queue`, `still-creation-provider`) backed by a fresh D1 database running all 74 historical migrations intact plus additive `0076+` migrations, replaces OpenAI edge headers with WorkOS AuthKit hosted OIDC behind a single async `IdentityProvider` boundary, and unlocks Tier 1 capabilities across three progressive rings while closing `DG-001`.

## Goals

*   **G1 — Complete decoupling from OpenAI Sites:** Remove runtime and build dependencies on `.openai/hosting.json`, `dist/.openai/`, the 41-migration hold, and `oai-authenticated-user-*` / `"openai-workspace"` assumptions while preserving per-route HTML surface isolation (`writeRouteEntries`) and exact-resource public-share isolation (`/share/*`, `/api/shared/*`, `/selected-output-shared/*`).
*   **G2 — 1-to-1 capability parity on standalone Cloudflare:** Run all previously deployed Forma applications (`creative`, `canvas`, `operations`, `product`, `knowledge`, `engineering`, `laboratory`, `public-share`, `still`, `experiences`, and `marketing`) on standalone Cloudflare Workers Paid + D1 + R2 from a clean database with zero transferred OpenAI Sites data.
*   **G3 — Durable invite-only-to-public authentication:** Authenticate users through WorkOS AuthKit hosted OIDC with Worker-owned `__Host-forma-session` cookies, fail-closed CSRF protection on mutating `/api/*` routes, break-glass first-admin bootstrap, invite-only cohort gating (`pilot_participants`), and a configuration-only switch to open public sign-in later without changing `users.user_id` or `stream_id`.
*   **G4 — Staged Tier 1 activation and `DG-001` closure:** Deploy and verify all three Cloudflare Workers under one CI/CD pipeline across three sequential rings:
    *   *Ring 1:* Core apps, WorkOS AuthKit, clean 74-migration D1 + `0076_ordinary_image_outbox.sql`, R2, versioned `FORMA_ENCRYPTION_ROOT_KEYS`, and structured-logged Cron cleanup/retention sweeps.
    *   *Ring 2:* `forma-ordinary-image-queue` with structured failure logging and DLQ alerting, producing live Cloudflare Queue/Cron receipts that close **`DG-001`**.
    *   *Ring 3:* Native Memory live/derivation/profile/resource pipelines (`MEM-001..MEM-003`, backed by D1 cohort entitlements and partitioned Cron schedules) and Still creation/semantic search (`still-creation-provider` with scoped policy triggers, Vectorize `sourceKey` metadata index, and expiry cron).
*   **G5 — Offline local development and operational debuggability:** Keep `pnpm dev` and `pnpm test` functional without cloud credentials via explicit non-production dev-auth mode and local stubs, while adding structured per-step Cron/Queue logs, DLQ alerting, and a tested `wrangler rollback` procedure for staging and production.

## Non-Goals

*   **NG1 — Data migration from OpenAI Sites:** No production D1 rows, R2 objects, user records, or encryption keys will be exported or imported from OpenAI Sites.
*   **NG2 — Non-Cloudflare re-platforming:** Porting Forma to Netlify, Supabase, Vercel, Fly.io, or Postgres is out of scope.
*   **NG3 — Historical migration squashing:** The 74 existing `drizzle/*.sql` migrations and `drizzle/meta/_journal.json` entries will be preserved intact rather than squashed or rewritten.
*   **NG4 — Custom password/passkey/SMTP auth infrastructure:** Forma will not store password hashes, run password KDFs in Workers, build custom 4-language login/recovery forms, or integrate a separate transactional email vendor.
*   **NG5 — Day-one Tier 2 and excluded features:** Selected-Output Sharing (`SH-001`), Guest Custody (`GS-001`), Full Multi-Route Durable Generation (`DG-002..DG-011`), Sponsored Generation (`SP-001`, `SP-002`), and internal eval harnesses (`worker/memory-benchmark`, `evals/generation-reliability/native-host`) remain disabled and out of scope for this cutover.

## Open Questions

*   **OQ1 — Custom domain and WorkOS callback origin:** Which exact staging and production hostnames will host `forma-app` and serve as the registered WorkOS AuthKit redirect URIs (`https://<host>/api/auth/callback`)?
*   **OQ2 — Primary Worker compressed bundle size:** Does the bundled `worker/index.ts` (682 `.ts` files plus vendored `mpg123/decoder.wasm`) stay comfortably below Cloudflare Workers Paid's 10 MB compressed script limit and 400 ms startup CPU limit, or must dormant subsystems (`mpg123/decoder.wasm`, `memory-benchmark`) be tree-shaken out before Ring 1?
*   **OQ3 — Alert sink for 3 AM SRE paging:** Which external notification endpoint (Slack webhook, email webhook, or PagerDuty) should receive Cron consecutive-failure and `forma-ordinary-images-dead` DLQ alerts?
*   **OQ4 — Initial cohort spend ceilings:** What exact default values for `FORMA_USER_COST_LIMIT_USD`, `FORMA_WORKSPACE_COST_LIMIT_USD`, and `FORMA_USER_TOKEN_LIMIT` should be pinned in `wrangler.jsonc` before inviting the first cohort?

## Critical User Journeys (CUJs)

### CUJ 1: Invited Cohort User Signs In and Lands on Deep Link

*   **Given**: A standalone Cloudflare deployment (`forma-app`) configured with WorkOS AuthKit, `FORMA_PILOT_COHORT_ID` active, and an invited user's normalized email recorded in `pilot_participants`.
*   **When**: The unauthenticated user opens a deep link such as `/canvas` or `/projects`, is redirected (`302`) to `/api/auth/login?returnTo=/canvas`, completes authentication on WorkOS AuthKit's hosted UI, and returns to `/api/auth/callback`.
*   **Then**: `forma-app` exchanges the authorization code, verifies the WorkOS OIDC token, validates cohort membership, upserts the user record keyed by stable WorkOS subject ID, sets `__Host-forma-session` (`HttpOnly; Secure; SameSite=Lax; Path=/`), redirects to `/canvas`, streams SSR session bootstrap, and loads the authorized application without raw JSON errors or console `401`s.

### CUJ 2: Uninvited Visitor Is Denied Cleanly Without Leaking Private Assets

*   **Given**: `FORMA_PILOT_COHORT_ID` is active and a visitor completes WorkOS AuthKit login with an email not listed in `pilot_participants` and not in `FORMA_ADMIN_EMAILS`.
*   **When**: WorkOS redirects back to `/api/auth/callback`, or the visitor directly requests `/protected-assets/*` or `/api/*`.
*   **Then**: The callback denies workspace admission without issuing an active workspace session, renders a localized HTML explanation of invite-only access (with a sign-out/switch-account link), and all `/protected-assets/*` and `/api/*` requests fail closed with `401`/`403` JSON.

### CUJ 3: Authenticated User Signs Out Across Open Tabs

*   **Given**: An authenticated user has two browser tabs open (one in `/projects`, one in `/canvas` with an active project context cookie and local caches, or an admin with an active `forma_impersonation` session).
*   **When**: The user triggers Sign Out from any authenticated shell (`forma-shell`, `forma-platform-shell`, `still`, or `experiences`).
*   **Then**: `forma-app` increments the user's `session_version` in D1, revokes any bound impersonation/project-context state, clears `__Host-forma-session`, `__Host-forma-impersonation`, and `__Host-forma-project-context`, broadcasts logout over `BroadcastChannel` so all open tabs immediately retire private caches/buffers, and redirects to `/marketing` or `/login`.

### CUJ 4: Public Share Recipient Views Shared Link While Signed-In Isolation Holds

*   **Given**: A valid share token exists at `/share/<token>`, and a visitor opens it (either anonymously or in a browser that holds a `__Host-forma-session` cookie for another account).
*   **When**: The browser requests `/share/<token>` and `/api/shared/<token>`.
*   **Then**: `forma-app` serves the `<forma-public-share>` shell without executing `resolveIdentity`, without refreshing or emitting `Set-Cookie`, without streaming `script#forma-session-bootstrap`, and without exposing any signed-in account state.

### CUJ 5: Ring 2 Image Generation Runs Durably Through Cloudflare Queue (`DG-001`)

*   **Given**: Ring 2 is deployed with `forma-ordinary-image-queue` connected to `forma-app` via private Service Binding `APP`, Cloudflare Queue `forma-ordinary-images`, and DLQ `forma-ordinary-images-dead`.
*   **When**: An enrolled user triggers an ordinary Still image generation job, and either (a) completes normally or (b) encounters a transient `503` then succeeds on retry, or (c) exhausts 3 retries.
*   **Then**: The job is swept, enqueued, and executed without browser presence; every attempt logs structured `{ jobId, attempt, status, durationMs }`; permanent `400`/`404` errors do not retry; exhausted jobs land in `forma-ordinary-images-dead`, record an incident row, and trigger an alert; and the live delivery/retry/DLQ receipts satisfy `DG-001`.

### CUJ 6: Local Developer Runs `pnpm dev` and `pnpm test` Offline

*   **Given**: A fresh checkout with no Cloudflare account login, no WorkOS credentials, and no external AI provider keys.
*   **When**: The developer runs `pnpm install`, `pnpm dev`, and `pnpm validate:fast` / `pnpm test:source`.
*   **Then**: Explicit non-production dev-auth mode (`FORMA_DEV_LOCAL_AUTH=true`) provides a seeded local session (with a toggleable path to exercise real login/401 flows), local stubs back Queue/AI/Vectorize bindings, and all local validation checks pass without network access.

## Technical Plan (Architecture)

### 1. Target Cloudflare Topology (3 Least-Privilege Workers, 1 Deploy Pipeline)

Forma deploys as three separate Cloudflare Workers on **Workers Paid** (`$5/mo` base), coordinated by a single root `wrangler.jsonc` / CI pipeline so companion Workers deploy before `forma-app`:

```text
                        HTTPS (custom domain)
                                 │
                                 ▼
              ┌──────────────────────────────────────┐
              │  forma-app (Primary Worker + ASSETS) │
              │  run_worker_first: ["/*", "!/assets/*"]
              │  Bindings: DB (D1), MEDIA (R2),      │
              │            Cron Triggers,            │
              │            STILL_CREATION_SEARCH,    │
              │            STILL_CREATION_ORGANIZER  │
              └──────┬──────────────────────┬────────┘
                     │                      │
      Private Service Binding (APP)   Private Service Bindings
      HMAC-SHA256 (dual-key)          Bearer Token (dual-key)
      (public /api/internal/* = 404)  (workers_dev: false, routes: [])
                     │                      │
                     ▼                      ▼
     ┌─────────────────────────┐  ┌──────────────────────────────┐
     │ forma-ordinary-image-   │  │ still-creation-provider      │
     │ queue                   │  │ Bindings:                    │
     │ workers_dev: false      │  │   AI (Workers AI)            │
     │ routes: []              │  │   VECTORS (1024d cosine +    │
     │ cpu_ms: 300000          │  │            sourceKey index)  │
     │ Cron: */1 * * * *       │  │   STATE (separate D1)        │
     │ Queue:                  │  │   Cron: */15 * * * *         │
     │   forma-ordinary-images │  │         (expiry sweep)       │
     │   DLQ: ...-images-dead  │  └──────────────────────────────┘
     └─────────────────────────┘
```

*   **`forma-app`** owns public HTTP ingress, static asset serving (`ASSETS`), WorkOS AuthKit OIDC callbacks, session/RBAC/consent enforcement, D1 (`DB`), R2 (`MEDIA`), and external AI provider credentials (`OPENAI_API_KEY`, `FAL_KEY`, `JEV_API_KEY`).
*   **`forma-ordinary-image-queue`** holds zero D1, R2, or AI provider credentials, returns `404` on `fetch()`, and isolates the 300 s `cpu_ms` budget and `max_concurrency: 1` Queue consumer from HTTP traffic. `forma-app` rejects `/api/internal/ordinary-images/*` unless the request arrives over the internal `forma.internal` Service Binding host.
*   **`still-creation-provider`** holds zero user auth tables, `FORMA_ENCRYPTION_ROOT_KEYS`, R2 media, or paid OpenAI/Fal keys. It isolates Workers AI (`@cf/baai/bge-large-en-v1.5`, `@cf/meta/llama-3.3-70b-instruct-fp8-fast`), Vectorize (`VECTORS`), and its own D1 (`STATE`), and adds a 15-minute Cron Trigger to run its existing `sweepCreationProvider` expiry cleanup.

### 2. Authentication & Session Architecture (WorkOS AuthKit + Async `IdentityProvider`)

```text
Browser ──(GET /canvas, no cookie)──► forma-app
  ▲                                      │ 302 /api/auth/login?returnTo=/canvas
  │                                      ▼
  │         ┌──(PKCE + state cookie)── forma-app (/api/auth/login)
  │         │  302 to WorkOS AuthKit Hosted UI
  │         ▼
  │   WorkOS AuthKit ──(user signs in)──► GET /api/auth/callback?code=...&state=...
  │                                            │
  │                                            ├─ Validate state + PKCE verifier
  │                                            ├─ Exchange code -> verify OIDC JWT (JWKS)
  │                                            ├─ Check invite cohort (pilot_participants)
  │                                            │  or FORMA_ADMIN_EMAILS break-glass
  │                                            ├─ Upsert users row (stable WorkOS sub)
  │                                            └─ Set __Host-forma-session (HttpOnly,
  │                                               Secure, SameSite=Lax, Path=/)
  └───────────────(302 /canvas + SSR session bootstrap)───────────┘
```

*   **Single Async Identity Boundary:** Replace the synchronous `identityFromRequest(request)` in `worker/principal-request-core.ts` with `resolveIdentity(request, env): Promise<VerifiedIdentity | null>`. Every caller (`readExistingPrincipalRequest`, `requireExistingHoldAdministrator`, `requirePlatformAssistantPrincipal`, `worker/index.ts` SSR session streaming, `workspaces-api.ts`, and the four retained-custody/share modules) reads identity exclusively through this port.
*   **Hard Cutover off OpenAI Edge Headers:** In standalone Cloudflare mode, inbound `oai-authenticated-user-*` headers are ignored completely so public visitors cannot spoof identity. Local development bypass (`dev-local-creative`) is gated behind an explicit non-production environment flag (`FORMA_DEV_LOCAL_AUTH=true`) rather than hostname alone, and supports a dev toggle to exercise real `401`/login flows locally.
*   **One-Read Session Verification & Instant Revocation:** `__Host-forma-session` carries a compact payload (`{ sid, sub, sv, exp, kid }`) signed with `HMAC-SHA256` using versioned `FORMA_AUTH_SIGNING_KEYS` (strictly separate from `FORMA_ENCRYPTION_ROOT_KEYS`). Signature and expiry verify in-Worker via Web Crypto with zero extra D1 round-trip; revocation (`sv === users.session_version`) is folded into the existing `PRINCIPAL_WITH_ACCESS_SQL` query so hot-path auth stays **1 D1 read**.
*   **Identity Source Allowlist Update:** Register `"forma-session"` alongside existing sources in all six server/UI allowlists (`worker/access-policy.ts`, `worker/enterprise-api.ts`, `worker/workspaces-api.ts`, `worker/provisioning-api.ts`, `worker/memory-live-authority.ts`, `src/components/forma-workspace-settings.ts`).
*   **Invite-Only to Public Sign-In Transition:** While `FORMA_PILOT_COHORT_ID` is set, `/api/auth/callback` admits only emails matching `pilot_participants` (or `FORMA_ADMIN_EMAILS`). Denied users receive a localized HTML denial page with a sign-out/switch-account action rather than raw JSON. Opening public sign-in later requires only clearing the cohort gate (no auth rewrite and no `users.user_id` migration because WorkOS `sub` is already the stable primary key).
*   **Sign-Out & Multi-Cookie Coupling:** Migrate `forma_impersonation` and `forma_project_context` to `__Host-` prefixes on HTTPS and bind both to the parent `session_id`. `POST /api/auth/logout` increments `users.session_version`, revokes bound impersonation rows, clears all three cookies, and notifies open tabs over `BroadcastChannel("forma-auth-session-v1")` to immediately retire private caches, IndexedDB queues, and media buffers.
*   **Public-Share & Marketing Isolation:** Route classification executes before `resolveIdentity`. `/share/*`, `/api/shared/*`, `/selected-output-shared/*`, `/marketing*`, and `/api/auth/*` never run SSR session personalization, never emit static session prefetch, and public-share/marketing routes never read or emit auth cookies.

### 3. Fail-Closed CSRF & Route Security

*   **HTML vs. API Unauthenticated Handling:** Unauthenticated `GET` navigations to protected HTML routes (`Accept: text/html`) return `302` to `/api/auth/login?returnTo=<validated-same-origin-path>`. All `/api/*` and `/protected-assets/*` requests continue to fail closed with `401`/`403` JSON.
*   **Fail-Closed Mutation Gate:** Harden the mutating `/api/*` middleware in `worker/index.ts` so every cookie-authenticated `POST`/`PUT`/`PATCH`/`DELETE` request (outside explicit HMAC internal Service Binding routes) rejects `Sec-Fetch-Site: cross-site` **and** rejects requests where both `Origin === url.origin` and `Sec-Fetch-Site: same-origin` are absent.

### 4. Build Pipeline, D1 Migrations & Schema Integrity

*   **Host-Agnostic Route Entry Plugin:** Split `build/sites-vite-plugin.ts` into a host-agnostic `routeEntriesPlugin` (retaining `writeRouteEntries` so per-route HTML files keep `<forma-public-share>`, `<forma-platform-shell>`, and isolated surface preloads, while excluding `/api/auth/*` from session prefetch) and retire `.openai/hosting.json`, `dist/.openai/`, and the 41-migration hold (`build/release-migrations.ts` / `build/memory-migration-release.json`).
*   **Root Wrangler Configuration:** Add a root `wrangler.jsonc` defining `staging` and `production` environments and point `@cloudflare/vite-plugin` at it (with zero-credential Miniflare local stubs for `pnpm dev` / `pnpm test`).
*   **Clean Append-Only D1 Migrations:** Preserve all 74 historical `drizzle/*.sql` files (`0000_lively_owl.sql` through `0075_still_user_settings.sql`) byte-for-byte so every SQLite trigger and pinned `sqlite_schema` digest remains intact. Append new migrations sequentially:
    *   `0076_standalone_auth_and_image_outbox.sql` (Ring 1/2): adds `users.session_version` (default `1`), `auth_oauth_states` (short-lived PKCE/state store), `ordinary_image_outbox` (promoted from `db/operations/ordinary-image-queue.sql`), `cron_run_receipts`, and `queue_dlq_incidents`. None of its DDL references memory-derivation table names, avoiding `worker/memory-derivation-store.ts`'s `instr()` filter trap.
    *   `0077_still_creation.sql`, `0078_still_creation_search.sql`, and `0079_still_semantic_index.sql` (Ring 3): renumbered from `drizzle/candidates/` with the 27 unconditional policy triggers in `still_semantic_index.sql` scoped by `organization_id` / `project_access_id` so a single membership change never triggers a global tenant re-embedding storm.
*   **Pre-Deploy Migrations & Bundle Budget:** Apply migrations exclusively via `wrangler d1 migrations apply --remote` in CI before Worker rollout, gate cold-start `ensureSchema()` DDL batches off in production, and verify compressed bundle size (`< 10 MB`) and cold startup (`< 400 ms`) via `wrangler deploy --dry-run`.

### 5. Three-Ring Activation & SRE Observability

*   **Ring 1 (Core Cutover):** Deploy `forma-app` + `ASSETS` + D1 (`0000`–`0076`) + R2 + WorkOS AuthKit + versioned `FORMA_ENCRYPTION_ROOT_KEYS`. Partition `worker/index.ts:default.scheduled` by `controller.cron` (separating fast maintenance/retention sweeps from slower AI derivation passes) and emit structured JSON logs (`{ event: "cron.step", cron, step, ok, durationMs, error }`) recording all failures rather than stopping at the first error. Keep Memory and Still AI flags OFF.
*   **Ring 2 (Ordinary Image Queue + `DG-001` Closure):** Align secret names (`IMAGE_QUEUE_SECRET` / `FORMA_ORDINARY_IMAGE_QUEUE_SECRET`) with dual-secret verification, log `{ event: "ordinary_image_queue.attempt", jobId, attempt, status, durationMs, error }` on every attempt, stop retrying permanent `400`/`404` responses, add a DLQ consumer on `forma-ordinary-images-dead` writing to `queue_dlq_incidents` and firing an alert, and deploy `forma-ordinary-image-queue`. Qualifying real Queue delivery, retry backoff, DLQ, and Cron sweep receipts closes **`DG-001`**.
*   **Ring 3 (Native Memory + Still Creation/Semantic Search):** Replace static comma-separated user-ID env allowlists (`FORMA_MEMORY_*_USER_IDS`, `FORMA_ORDINARY_IMAGE_QUEUE_USERS`) with D1 cohort/entitlement lookups so inviting a user never requires a Worker redeploy. Auto-inject `DEPLOYMENT_ID` / `SOURCE_SHA256` in CI. Apply `0077`–`0079` (with scoped triggers), create the Vectorize `sourceKey` metadata index, add `*/15 * * * *` expiry cron to `still-creation-provider`, and enable Native Memory and Still Creation flags behind per-pipeline kill switches.

## Alternatives Considered

### Alternative A: Full Platform Migration to Netlify or Supabase

*   **Pros**: Supabase bundles Postgres, GoTrue Auth, Storage, `pgmq`, and `pgvector` under a single vendor, avoiding a second auth service.
*   **Cons**: Requires porting 160 Drizzle SQLite tables, 74 SQLite migrations with `RAISE(ABORT)` triggers and `sqlite_schema` digest checks to Postgres, rewriting 663 Cloudflare Worker modules to Deno/Node, and rebuilding worker-first protected-asset routing (`run_worker_first`). Netlify also lacks built-in end-user auth (legacy Netlify Identity is deprecated).
*   **Reason for Rejection**: Rejected by author: violates 1-to-1 capability transition by introducing a multi-month database and runtime rewrite when Forma already runs natively on Cloudflare Workers, D1, and R2.

### Alternative B: Self-Hosted Authentication Inside Cloudflare Worker + D1 (Passkeys + Signed Invite URLs)

*   **Pros**: Keeps hosting and auth on one provider (Cloudflare) with zero external auth SaaS dependency and zero third-party MAU pricing tiers.
*   **Cons**: Cloudflare Workers cannot send arbitrary outbound SMTP emails for verification or account recovery and lacks Argon2id/scrypt (making password auth a CPU-DoS hazard). Requires building and maintaining localized 4-language/RTL sign-in, invite-redemption, passkey enrollment, and device-loss recovery UI plus ongoing auth security maintenance.
*   **Reason for Rejection**: Rejected by author: after Goldfish review, the operational liability and custom UI/recovery build cost outweigh adding one OIDC auth provider behind an async `IdentityProvider` port.

### Alternative C: Clerk as the External Auth Manager

*   **Pros**: Built-in waitlist/restricted sign-up toggle for invite-only cohorts and prebuilt UI components.
*   **Cons**: Clerk's primary UX benefit relies on loading `@clerk/clerk-js` across Forma's four standalone Lit/HTML entry points (`index.html`, `still.html`, `experiences.html`, `marketing.html`) and relaxing strict CSP (or maintaining a custom proxy domain). Carries steeper MAU and enterprise SSO pricing (10k free MAU vs. WorkOS AuthKit's 1M free MAU and native B2B org/SCIM alignment with Forma's existing enterprise APIs).
*   **Reason for Rejection**: Rejected by author: higher integration friction against Forma's strict CSP and multi-entry custom-element architecture than WorkOS AuthKit's hosted OIDC redirect flow.

### Alternative D: Cloudflare Access (Zero Trust) as an Interim Invite-Only Bridge

*   **Pros**: Same Cloudflare account, zero custom login UI, and supports signed `Cf-Access-Jwt-Assertion` verification in Workers.
*   **Cons**: Seat-billed for teams rather than public consumer sign-in; forces throwaway edge-auth plumbing and risks an identity migration across `users.user_id` / `stream_id` when opening public sign-in later.
*   **Reason for Rejection**: Rejected by author: building throwaway Cloudflare Access plumbing only to replace it before public launch creates avoidable identity-migration risk.

### Alternative E: Squashing or Bypassing the 74 Historical SQL Migrations on a Fresh D1

*   **Pros**: Fewer SQL files to replay when provisioning a brand-new database.
*   **Cons**: `db/schema.ts` does not contain Forma's SQLite `RAISE(ABORT)` triggers, runtime modules pin exact `sqlite_schema` DDL digests (e.g., `worker/memory-derivation-store.ts`), and repository policy (`AGENTS.md`) requires preserving historical SQL, journal entries, and snapshots.
*   **Reason for Rejection**: Rejected by author: breaks runtime schema-integrity guards and trigger invariants while saving only seconds on an empty D1 database.

### Alternative F: Collapsing All Three Cloudflare Workers Into One Worker

*   **Pros**: Fewer Wrangler manifests and no cross-worker Service Binding secrets.
*   **Cons**: Collapses credential and data blast-radius boundaries (`workers/ordinary-image-queue` has no D1/R2/provider keys; `workers/creation-provider` has no user auth/encryption/provider keys), couples 300 s queue/Workers AI CPU budgets to HTTP ingress, and increases risk of hitting Cloudflare's 10 MB compressed Worker bundle / 400 ms startup CPU limits.
*   **Reason for Rejection**: Rejected by author: erodes least-privilege isolation and operational fault containment when a single CI pipeline can deploy all three Workers cleanly.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Privacy**:
    *   Inbound `oai-authenticated-user-*` headers are stripped/ignored in standalone Cloudflare mode; local dev auth requires explicit `FORMA_DEV_LOCAL_AUTH=true` and is forbidden in staging/production configs.
    *   `FORMA_AUTH_SIGNING_KEYS` (versioned JSON map + active `kid`) is strictly separate from `FORMA_ENCRYPTION_ROOT_KEYS` (versioned JSON map + `FORMA_ENCRYPTION_ROOT_KEY_VERSION`) so session-key rotation never invalidates encrypted tenant data and vice versa.
    *   All mutating cookie-authenticated `/api/*` routes enforce fail-closed `Origin`/`Sec-Fetch-Site` checks; `/share/*`, `/api/shared/*`, `/selected-output-shared/*`, and `/marketing*` never read, refresh, or emit auth cookies.
    *   Companion Workers (`forma-ordinary-image-queue`, `still-creation-provider`) set `workers_dev: false`, `preview_urls: false`, and `routes: []`; public requests to `/api/internal/*` on `forma-app` return `404`.
    *   Structured logs (`cron.step`, `ordinary_image_queue.attempt`, `auth.deny`) never log raw emails, tokens, cookies, prompts, or private content.
*   **Performance, Quotas & Cost**:
    *   Hot-path auth stays at **1 D1 read** (Web Crypto HMAC check + `session_version` verification inside `PRINCIPAL_WITH_ACCESS_SQL`).
    *   Primary Worker compressed bundle must stay under Cloudflare Workers Paid's 10 MB cap and 400 ms startup CPU cap (verified via `wrangler deploy --dry-run` in CI).
    *   Ring 3 `still_semantic_index.sql` policy triggers must be scoped by `organization_id`/`project_access_id` to prevent full-table D1 write amplification and Workers AI re-embedding storms; `still-creation-provider` retains its own separate D1 (`STATE`).
    *   Hard spend caps (`FORMA_USER_COST_LIMIT_USD`, `FORMA_WORKSPACE_COST_LIMIT_USD`, `FORMA_USER_TOKEN_LIMIT`) and Cloudflare billing alerts must be configured before inviting cohort users.
*   **Rollout & Rollback**:
    *   CI takes a D1 Time Travel bookmark (`wrangler d1 time-travel info`) before `wrangler d1 migrations apply --remote`, deploys companion Workers before `forma-app`, and enforces expand-and-contract additive migrations so `wrangler rollback` of any Worker version stays schema-compatible.
    *   Every Ring 2 and Ring 3 background pipeline retains an independent env kill switch (`FORMA_ORDINARY_IMAGE_QUEUE_QUALIFIED=""`, `FORMA_MEMORY_SCHEDULING_ENABLED="false"`, `FORMA_MEMORY_DERIVATION_PROCESSING_ENABLED="false"`, `CREATION_PROVIDER_ENABLED="false"`, `STILL_CREATION_INDEX_ENABLED="false"`) for 1-command emergency pause without rolling back core authoring or auth.

--------------------------------------------------------------------------------

### Additional Resources

*   [`EGM.md`](../../EGM.md) — Root repository blueprint and subsystem boundaries.
*   [`worker/EGM.md`](../../worker/EGM.md), [`db/EGM.md`](../../db/EGM.md), [`drizzle/EGM.md`](../../drizzle/EGM.md), [`build/EGM.md`](../../build/EGM.md), [`workers/EGM.md`](../../workers/EGM.md) — Verified package contracts for the affected subsystems.
*   [`docs/backlog.md`](../backlog.md) — Central backlog tracking `DG-001..DG-011`, `MEM-001..MEM-003`, `SH-001`, `GS-001`, and `SP-001..SP-002`.
*   [`docs/forma-mini-app-original-plan-status-2026-09-17.md`](../forma-mini-app-original-plan-status-2026-09-17.md) — Held patch inventory for `SH-001` and `GS-001`.
*   [`docs/durable-generation-activation-2026-09-17.md`](../durable-generation-activation-2026-09-17.md) — Activation gates for `DG-001..DG-011`.

### Future Improvements

*   **Selected-Output Sharing (`SH-001`)**: Apply the three held patches (`fddfb67`, `9d3a1528`, `0062f677`), verify cookie-free public isolation under the Cloudflare custom domain, and enable share creation in a dedicated follow-up milestone.
*   **Full Durable Generation (`DG-002..DG-011`)**: Promote `docs/activation-candidates/output-durable.sql` into the migration journal and wire multi-route durable Run, stop/cancel, reconciliation, and fault-matrix testing on top of the `DG-001` runtime verified in Ring 2.
*   **Public Sign-In & Guest Custody (`GS-001`)**: Disable the `FORMA_PILOT_COHORT_ID` gate when opening public sign-in via WorkOS AuthKit, then revisit `GS-001` with patch `906d6f64` and Cloudflare WAF/rate limiting.
*   **Higher-Throughput Image Queue**: Raise `forma-ordinary-image-queue` `max_concurrency` above `1` and replace 1-minute idle polling with direct enqueue on job creation plus a 5–15 minute reconciliation sweep once cohort traffic grows.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

All changes below execute in three deployment rings (Ring 1: Core + Auth + Cron; Ring 2: Ordinary Image Queue + `DG-001`; Ring 3: Native Memory + Still Creation/Semantic Search). Each item lists the exact file, action, and rationale so implementation requires no unresolved architectural decisions.

### Target Files to Create/Modify

#### 1. `wrangler.jsonc` (Create)
*   **Type / Scope**: Root Cloudflare Worker Configuration (`forma-app`)
*   **Proposed Changes**: Define `main: "./worker/index.ts"`, `compatibility_date`, `compatibility_flags: ["nodejs_compat"]`, `assets: { binding: "ASSETS", directory: "./dist/client", not_found_handling: "single-page-application", run_worker_first: ["/*", "!/assets/*"] }`, `observability: { enabled: true, head_sampling_rate: 1 }`, `triggers.crons` (separate cadences for fast cleanup/retention vs. slower AI derivation), and `env.staging` / `env.production` blocks binding D1 (`DB`), R2 (`MEDIA`), Service Bindings (`STILL_CREATION_SEARCH`, `STILL_CREATION_ORGANIZER`), and default-off Ring 2/3 feature flags + cost ceilings (`FORMA_USER_COST_LIMIT_USD`, `FORMA_WORKSPACE_COST_LIMIT_USD`, `FORMA_USER_TOKEN_LIMIT`). Keep `FORMA_DEV_LOCAL_AUTH` unset in `staging` and `production`.
*   **Rationale**: Replaces `.openai/hosting.json` and inline placeholder bindings in `vite.config.ts` with declarative multi-environment Cloudflare configuration.

#### 2. `build/route-entries-vite-plugin.ts` (Create), `build/sites-vite-plugin.ts` (Modify / Retire Sites Packaging), `vite.config.ts` (Modify)
*   **Type / Scope**: Vite Build & Route Surface Isolation
*   **Proposed Changes**:
    *   Extract `writeRouteEntries` and `SITE_ROUTE_ENTRIES` from `build/sites-vite-plugin.ts` into `build/route-entries-vite-plugin.ts` so every route in `src/platform/applications.ts` continues to emit isolated per-route HTML entries (`<forma-public-share>` for `/share`, `<forma-platform-shell>` for internal platform apps, surface preloads) while excluding `/api/auth/*` and `/login` from static session prefetch.
    *   Update `vite.config.ts` to stop statically importing `./.openai/hosting.json`, load `routeEntriesPlugin()` instead of `sites()`, and pass `wrangler.jsonc` (with local Miniflare defaults) to `@cloudflare/vite-plugin`.
    *   Keep `build/release-migrations.ts` and `build/memory-migration-release.json` only if needed for historical release verification tests, or replace the 41-migration hold in `pnpm build` with a standalone journal integrity check against `drizzle/meta/_journal.json`.
*   **Rationale**: Decouples builds from `.openai/` and the 41-migration Sites hold without breaking `/share` isolation or platform app shells.

#### 3. `drizzle/0076_standalone_auth_and_image_outbox.sql` (Create), `drizzle/meta/_journal.json` (Modify), `db/schema.ts` (Modify)
*   **Type / Scope**: Ring 1/2 Additive D1 Schema & Drizzle Migrations
*   **Proposed Changes**:
    *   Append migration `0076_standalone_auth_and_image_outbox.sql` (preserving `0000`–`0075` byte-for-byte):
        *   `ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 1;`
        *   `CREATE TABLE auth_oauth_states (state_hash TEXT PRIMARY KEY, pkce_verifier TEXT NOT NULL, return_to TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);`
        *   Promote `ordinary_image_outbox` and `ordinary_image_outbox_due` from `db/operations/ordinary-image-queue.sql`.
        *   `CREATE TABLE cron_run_receipts (run_id TEXT PRIMARY KEY, cron TEXT NOT NULL, step TEXT NOT NULL, ok INTEGER NOT NULL, duration_ms INTEGER NOT NULL, error_code TEXT, recorded_at TEXT NOT NULL);`
        *   `CREATE TABLE queue_dlq_incidents (incident_id TEXT PRIMARY KEY, queue_name TEXT NOT NULL, job_id TEXT NOT NULL, attempts INTEGER NOT NULL, last_status INTEGER, error_code TEXT, recorded_at TEXT NOT NULL, resolved_at TEXT);`
    *   Ensure zero DDL text in `0076` references any `memory_derivation_*` table name (avoiding `worker/memory-derivation-store.ts`'s `instr()` filter).
    *   Mirror the new tables/columns in `db/schema.ts` and register `0076` in `drizzle/meta/_journal.json`.
*   **Rationale**: Provides single-read session revocation, PKCE state storage, Ring 2 image-queue persistence, and 3 AM SRE receipts without breaking pinned `sqlite_schema` digests.

#### 4. `drizzle/0077_still_creation.sql`, `drizzle/0078_still_creation_search.sql`, `drizzle/0079_still_semantic_index.sql` (Create — Ring 3), `drizzle/candidates/` (Update README / Retire after Promotion)
*   **Type / Scope**: Ring 3 Additive D1 Migrations
*   **Proposed Changes**:
    *   Promote `drizzle/candidates/0074_still_creation.sql` → `0077_still_creation.sql` and `0075_still_creation_search.sql` → `0078_still_creation_search.sql` (resolving the `0074`/`0075` collision with `0074_still_action_outcomes.sql` and `0075_still_user_settings.sql`).
    *   Promote `drizzle/candidates/still_semantic_index.sql` → `0079_still_semantic_index.sql` **after** scoping all 27 policy triggers (`organization_projects`, `organization_memberships`, `project_memberships`, `capability_grants`, etc.) with `WHERE` predicates matching the affected `organization_id` / `project_access_id` / `user_id` instead of unconditional full-table `UPDATE creation_search_partitions`.
    *   Register `0077`–`0079` in `drizzle/meta/_journal.json` and update `db/schema.ts`.
*   **Rationale**: Unlocks Still creation and semantic search in Ring 3 while eliminating the global re-embedding trigger storm and migration number collisions.

#### 5. `worker/auth-workos.ts` (Create) & `worker/principal-request-core.ts` (Modify)
*   **Type / Scope**: Async `IdentityProvider` Port & WorkOS AuthKit OIDC Handler
*   **Proposed Changes**:
    *   Create `worker/auth-workos.ts` implementing:
        *   `GET /api/auth/login`: validates same-origin `returnTo`, generates PKCE verifier + random `state`, persists `sha256(state)` in `auth_oauth_states` (10-minute TTL), sets short-lived `__Host-forma-oauth-state` cookie, and returns `302` to WorkOS AuthKit authorize URL.
        *   `GET /api/auth/callback`: verifies state cookie against `auth_oauth_states` (single-use delete), exchanges code at WorkOS token endpoint, verifies OIDC JWT signature via cached WorkOS JWKS (`crypto.subtle`), checks `FORMA_PILOT_COHORT_ID` / `pilot_participants` (or `FORMA_ADMIN_EMAILS` break-glass; renders localized HTML denial page on rejection), upserts `users` keyed by WorkOS `sub`, signs `__Host-forma-session` (`{ sid, sub, sv, exp, kid }`, `HttpOnly; Secure; SameSite=Lax; Path=/`) using active key from `FORMA_AUTH_SIGNING_KEYS`, and returns `302` to `returnTo`.
        *   `POST /api/auth/logout`: requires fail-closed CSRF check, increments `users.session_version`, revokes impersonation sessions bound to `sid`, clears `__Host-forma-session`, `__Host-forma-impersonation`, and `__Host-forma-project-context`, and returns `200 { ok: true }`.
        *   `resolveWorkosSession(request, env)`: verifies `__Host-forma-session` HMAC-SHA256 against `FORMA_AUTH_SIGNING_KEYS` (active + previous `kid`s) and returns `{ userId, email, displayName, source: "forma-session", sessionId, sessionVersion }`.
    *   Update `worker/principal-request-core.ts`: replace synchronous `identityFromRequest(request)` with async `resolveIdentity(request, env)`, remove `oai-authenticated-user-*` header trust in standalone mode, gate local dev identity behind `env.FORMA_DEV_LOCAL_AUTH === "true"`, fold `session_version` check into `PRINCIPAL_WITH_ACCESS_SQL` (1 D1 read), and emit structured PII-safe `auth.deny` logs.
*   **Rationale**: Establishes a single, provider-swappable auth boundary with zero frontend SDKs, zero CSP changes, 1-read D1 revocation, and invite-only-to-public flexibility.

#### 6. `worker/pilot-policy.ts`, `worker/project-request-context.ts`, `worker/access-policy.ts`, `worker/enterprise-api.ts`, `worker/workspaces-api.ts`, `worker/provisioning-api.ts`, `worker/memory-live-authority.ts`, `worker/native-retained-text-custody.ts`, `worker/native-retained-media-custody.ts`, `worker/native-stable-audio-share-proof.ts`, `worker/selected-output-share-lifecycle.ts`, `worker/experience-sponsor-intake-reads.ts`, `worker/experience-sponsor-story-intake-reads.ts` (Modify)
*   **Type / Scope**: Auth Consumer Migration & Identity-Source Allowlists
*   **Proposed Changes**:
    *   Migrate every direct `identityFromRequest` / `oai-authenticated-user-*` caller to `await resolveIdentity(request, env)`.
    *   Add `"forma-session"` to the `authentication_source` allowlist in `access-policy.ts`, `enterprise-api.ts`, `workspaces-api.ts`, `provisioning-api.ts`, and `memory-live-authority.ts`, and remove duplicate header-sniffing in `workspaces-api.ts` and `enterprise-api.ts`.
    *   Update `native-retained-text-custody.ts`, `native-retained-media-custody.ts`, `native-stable-audio-share-proof.ts`, and `selected-output-share-lifecycle.ts` to accept `"forma-session"` (retiring the hardcoded `source === "openai-workspace"` gate).
    *   Migrate `forma_impersonation` (`pilot-policy.ts`) and `forma_project_context` (`project-request-context.ts`) to `__Host-` prefixes on HTTPS and bind both to `sessionId`.
*   **Rationale**: Eliminates all 11+ hardcoded OpenAI Sites identity leaks that would otherwise fail closed with `403` or `unavailable()` on standalone Cloudflare.

#### 7. `worker/index.ts` & `worker/runtime.ts` (Modify)
*   **Type / Scope**: Main Worker Routing, CSRF Gate, SSR Bootstrap, Cron Partitioning & Cold-Start Schema Gate
*   **Proposed Changes**:
    *   Mount `/api/auth/login`, `/api/auth/callback`, and `/api/auth/logout` before protected routes.
    *   Enforce route-class separation before calling `resolveIdentity`: `/share/*`, `/api/shared/*`, `/selected-output-shared/*`, and `/marketing*` bypass auth completely and never read/emit auth cookies.
    *   Reject `/api/internal/*` on public ingress hosts (allow only `url.hostname === "forma.internal"` over Service Binding).
    *   Harden the mutating `/api/*` CSRF check (`worker/index.ts:149`) to fail closed when `Sec-Fetch-Site === "cross-site"` or when both `Origin === url.origin` and `Sec-Fetch-Site === "same-origin"` are absent.
    *   Return `302 /api/auth/login?returnTo=...` for unauthenticated HTML navigations (`Accept: text/html`) while keeping `401`/`403` JSON for `/api/*` and `/protected-assets/*`.
    *   Update SSR `streamNavigationSession` (`worker/index.ts:333`) to use `await resolveIdentity(request, env)` instead of checking `oai-authenticated-user-*` headers directly.
    *   Partition `default.scheduled(controller, env)` by `controller.cron`, wrap every step in structured JSON logging (`cron.step`) and `cron_run_receipts` writes, log all step errors (not just the first), and add `auth_oauth_states` expiry cleanup.
    *   Gate runtime `ensureSchema()` DDL batches in `worker/runtime.ts` behind `env.FORMA_RUNTIME_ENSURE_SCHEMA === "true"` (off in staging/production where `wrangler d1 migrations apply` owns schema state).
*   **Rationale**: Closes CSRF and SSR hydration regressions, enforces public-share isolation, eliminates cold-start DDL lock contention, and makes Cron failures debuggable at 3 AM.

#### 8. `workers/ordinary-image-queue/index.ts`, `workers/ordinary-image-queue/wrangler.jsonc` (Create from `.example.jsonc`), `worker/ordinary-image-queue.ts`, `worker/ordinary-image-queue-protocol.ts` (Modify — Ring 2)
*   **Type / Scope**: Companion Queue Worker & `DG-001` Qualification
*   **Proposed Changes**:
    *   Standardize secret handling across `IMAGE_QUEUE_SECRET` / `FORMA_ORDINARY_IMAGE_QUEUE_SECRET` and add dual-secret verification (`current,previous`) in `ordinary-image-queue-protocol.ts`.
    *   Update `workers/ordinary-image-queue/index.ts` to emit structured `{ event: "ordinary_image_queue.attempt", jobId, attempt, status, durationMs, error }` logs, acknowledge permanent `400`/`404` responses without pointless retries, distinguish `403` secret mismatches, and add a DLQ consumer (or scheduled DLQ handler) writing to `queue_dlq_incidents` and invoking the configured alert webhook.
    *   Replace static `FORMA_ORDINARY_IMAGE_QUEUE_USERS` env checks in `worker/ordinary-image-queue.ts` with D1 cohort/entitlement resolution (keeping an optional env override for single-user canary testing).
    *   Create `workers/ordinary-image-queue/wrangler.jsonc` (`staging`, `production`) with `workers_dev: false`, `preview_urls: false`, `routes: []`, Service Binding `APP`, Queue `forma-ordinary-images`, and DLQ `forma-ordinary-images-dead`.
*   **Rationale**: Makes Ring 2 queue execution observable, rotatable, and safe to qualify for **`DG-001`** closure.

#### 9. `workers/creation-provider/wrangler.jsonc` (Create from `.example.jsonc`), `worker/creation-provider-service.ts`, `worker/creation-interpret.ts`, `worker/memory-derivation-store.ts`, `worker/memory-document-profile.ts`, `worker/memory-derivation-worker.ts`, `worker/memory-scope-profile-store.ts` (Modify — Ring 3)
*   **Type / Scope**: Ring 3 Still Creation Provider & Native Memory Entitlements
*   **Proposed Changes**:
    *   Create `workers/creation-provider/wrangler.jsonc` (`staging`, `production`) with `workers_dev: false`, `preview_urls: false`, `routes: []`, `AI`, `VECTORS` (1024d cosine index with documented `wrangler vectorize create-metadata-index --property-name=sourceKey --type=string` preflight), separate D1 `STATE`, and **`triggers.crons: ["*/15 * * * *"]`** so `sweepCreationProvider` sweeps expired vectors.
    *   Add dual-token verification across `CREATION_PROVIDER_TOKEN` / `STILL_CREATION_PROVIDER_TOKEN` (`creation-provider-service.ts` and `creation-interpret.ts`).
    *   Replace static `FORMA_MEMORY_*_USER_IDS` env lists in `memory-derivation-store.ts`, `memory-document-profile.ts`, `memory-derivation-worker.ts`, and `memory-scope-profile-store.ts` with D1 cohort/entitlement checks (preserving env allowlist override for Ring 3 canarying) and propagate correlation IDs across Service Bindings.
*   **Rationale**: Fixes the missing Vectorize expiry cron and metadata index trap, enables zero-downtime token rotation, and removes per-user redeploy friction for invited cohort members.

#### 10. `src/platform/session-controller.ts`, `src/components/forma-shell.ts`, `src/components/forma-platform-shell.ts`, `src/components/forma-workspace-settings.ts`, `src/still/app.ts`, `src/experiences/view.ts`, `src/components/design-system/locales/` (Modify)
*   **Type / Scope**: Client Sign-Out, Cross-Tab Logout, Session Expiry Recovery & Localization
*   **Proposed Changes**:
    *   Add `signOut()` to `src/platform/session-controller.ts` calling `POST /api/auth/logout`, broadcasting `{ type: "logout" }` on `BroadcastChannel("forma-auth-session-v1")`, retiring local caches/IndexedDB queues/media buffers, and redirecting to `/marketing`.
    *   Add localized Sign Out actions to `forma-shell.ts`, `forma-platform-shell.ts`, `src/still/app.ts`, and `src/experiences/view.ts` (with `en`/`fr`/`ar`/`ja` copy in `src/components/design-system/locales/`), plus non-destructive session-expiry notices when `401` occurs mid-work so users can re-authenticate without silent data loss.
    *   Add `"forma-session"` to the identity-source selector in `src/components/forma-workspace-settings.ts`.
*   **Rationale**: Completes the end-to-end sign-out and session-expiry UX across every authenticated surface without loading any third-party auth SDK.

#### 11. `.github/workflows/deploy-cloudflare.yml` (Create), `scripts/validation.mjs`, `scripts/lib/validation-process.mjs`, `scripts/generate-memory-schema-repair.mjs`, `tests/architecture.test.mjs`, `tests/auth-workos.test.ts` (Create), `tests/validation-registry.json` (Modify)
*   **Type / Scope**: CI/CD Pipeline, Build Verification & Regression Tests
*   **Proposed Changes**:
    *   Create `.github/workflows/deploy-cloudflare.yml` running: `pnpm validate:fast` → focused source/runtime tests → `pnpm build` → `wrangler deploy --dry-run` (asserting `< 10 MB` compressed bundle) → D1 Time Travel bookmark (`wrangler d1 time-travel info`) → `wrangler d1 migrations apply --remote` → deploy companion Workers (`still-creation-provider`, `forma-ordinary-image-queue`) → deploy `forma-app` (auto-injecting `DEPLOYMENT_ID`/`SOURCE_SHA256`) → staging smoke checks (`/marketing`, `401` on `/api/session` & `/protected-assets/*`, cookie-free `/share/*`).
    *   Update `scripts/lib/validation-process.mjs` (fingerprint `wrangler.jsonc` instead of `.openai/hosting.json`), `scripts/validation.mjs` (remove the 41-migration Sites hold check from default `pnpm build`), and `tests/architecture.test.mjs` (assert standalone `dist/client` route entries rather than `dist/.openai/hosting.json`).
    *   Add `tests/auth-workos.test.ts` covering PKCE/state validation, JWKS verification, `oai-*` header rejection, fail-closed CSRF, `session_version` revocation, cross-tab sign-out, cookie-free `/share/*`, and `0076` `sqlite_schema` non-interference with Memory derivation; register it via `pnpm validate:inventory:update`.
*   **Rationale**: Prevents silent regressions in CI, keeps `pnpm validate` green without Sites artifacts, and enforces bundle/migration/rollback safety automatically.

#### 12. `docs/backlog.md`, `README.md`, `ARCHITECTURE.md` (Modify)
*   **Type / Scope**: Documentation & Backlog Continuity
*   **Proposed Changes**:
    *   Update `docs/backlog.md` to record `DG-001` closure evidence once Ring 2 qualifies on Cloudflare Queues + Cron, keep `SH-001`, `GS-001`, and `DG-002..DG-011` open with updated standalone-Cloudflare context, and record standalone Cloudflare cutover receipts.
    *   Update `README.md` and `ARCHITECTURE.md` to document `wrangler.jsonc`, WorkOS AuthKit setup, `FORMA_DEV_LOCAL_AUTH=true` local dev mode, and the 3-Worker Cloudflare deployment topology.
*   **Rationale**: Keeps repository architecture contracts and backlog tracking aligned with the standalone Cloudflare deployment.

### Verification Plan

*   **Compilation/Build & Bundle Budget**:
    *   `pnpm typecheck` (covers `src/`, `worker/`, `workers/`, `db/`, `build/`, and TS tests).
    *   `pnpm build` (verifies `routeEntriesPlugin`, CEM generation, `i18n:check`, and Vite build with zero `.openai/` dependency).
    *   `wrangler deploy --dry-run --outdir=/tmp/forma-bundle` (verifies compressed `forma-app` bundle `< 10 MB` and startup CPU `< 400 ms`).
*   **Static Analysis & Linting**:
    *   `pnpm validate:fast` (`typecheck` + full `lint`, including `verifyVendor` and `harness/eval-scope`).
    *   `pnpm i18n:check` and `pnpm cem:check` (verifies 4-locale parity for new sign-out / denial / expiry copy and updated manifests).
*   **Unit & Runtime Tests**:
    *   `pnpm validate:inventory:update && pnpm validate:inventory` (registers `tests/auth-workos.test.ts` and updated architecture/queue tests).
    *   `pnpm test:source` and `pnpm test:runtime` covering: WorkOS OIDC PKCE/state/JWKS flow, `oai-*` spoofing rejection, fail-closed CSRF, 1-read `session_version` revocation, cookie-free `/share/*` and `/marketing`, `0000`–`0079` fresh SQLite replay + `memory-derivation-store.ts` 23-profile `sqlite_schema` digest check, scoped 27-trigger partition isolation in `0079`, and `ordinary-image-queue` retry/DLQ/dual-secret handling.
*   **Staging E2E & Operational Drills (Before Production Cutover)**:
    *   **Ring 1 Staging Smoke**: Clean `wrangler d1 migrations apply --remote` (`0000`–`0076`), CUJ 1 (invited deep-link login), CUJ 2 (uninvited denial + `401` on `/protected-assets/*`), CUJ 3 (cross-tab sign-out), CUJ 4 (cookie-free `/share/<token>`), `FORMA_ENCRYPTION_ROOT_KEYS` `v1 → v2` rotation drill, `cron_run_receipts` verification, and `wrangler rollback` drill.
    *   **Ring 2 Staging Qualification (`DG-001`)**: Verify live `forma-ordinary-image-queue` enqueue, retry on transient `503`, non-retry on `400`/`404`, `forma-ordinary-images-dead` DLQ incident + alert firing, and `404` on public `/api/internal/*` ingress; record receipts to close `DG-001`.
    *   **Ring 3 Staging Qualification**: Verify partitioned `controller.cron` schedules, Native Memory derivation on D1 cohort entitlements with spend caps, `0077`–`0079` scoped trigger isolation (single org edit invalidates only that org's partitions), Vectorize `sourceKey` metadata index searchability, and 15-minute `still-creation-provider` expiry sweep logs.

--------------------------------------------------------------------------------

*Drafted with EGM*
