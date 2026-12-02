# Ordinary Image Queue Worker (`workers/ordinary-image-queue`)

## Overview
Companion Cloudflare Worker (`forma-ordinary-image-queue`) that sweeps pending ordinary-image jobs on a cron schedule, enqueues them onto a Cloudflare Queue, and consumes queued messages sequentially by invoking authenticated internal endpoints on the primary Forma worker via a service binding.

## Interface
- `[index.ts:default]` — Default export Cloudflare Worker handler object (no named exports) exposing `fetch`, `scheduled`, and `queue`.
- `[index.ts:default.fetch]` — `fetch(): Response`; always returns `new Response(null, { status: 404 })`.
- `[index.ts:default.scheduled]` — `async scheduled(_controller: unknown, env: Env): Promise<void>`; triggers an internal `sweep` call and enqueues returned jobs via `env.IMAGE_JOBS.sendBatch`.
- `[index.ts:default.queue]` — `async queue(batch: { messages: Message[] }, env: Env): Promise<void>`; processes each message sequentially by invoking internal `run` with `{ jobId: message.body.jobId }`.
- `[index.ts:Env]` — Local Worker env shape: `{ APP: Fetcher; IMAGE_JOBS: { sendBatch(messages: { body: { jobId: string } }[]): Promise<unknown> }; IMAGE_QUEUE_SECRET: string }` (imports `imageQueueRequest` from `../../worker/ordinary-image-queue-protocol.ts`).
- `[tsconfig.json:include]` — Extends `../../tsconfig.json` and includes `["index.ts", "../../worker/ordinary-image-queue-protocol.ts", "../../cloudflare.d.ts"]`.
- `[wrangler.example.jsonc:name]` — Worker `"forma-ordinary-image-queue"`, `main: "index.ts"`, `compatibility_date: "2026-09-22"`, `workers_dev: false`, `triggers.crons: ["* * * * *"]`, `limits.cpu_ms: 300000`.
- `[wrangler.example.jsonc:services]` — Service binding `APP` (`service: "REPLACE_WITH_QUALIFIED_FORMA_WORKER"`).
- `[wrangler.example.jsonc:queues.producers]` — Queue producer binding `IMAGE_JOBS` targeting queue `"forma-ordinary-images"`.
- `[wrangler.example.jsonc:queues.consumers]` — Queue consumer for `"forma-ordinary-images"` (`max_batch_size: 1`, `max_concurrency: 1`, `max_retries: 3`, `dead_letter_queue: "forma-ordinary-images-dead"`); no `d1_databases`, `r2_buckets`, or `vars` configured (`IMAGE_QUEUE_SECRET` must be provisioned as a secret).

## Invariants
- `[index.ts:default.fetch]` — Always responds with HTTP `404` and a `null` body; maintains no public ingress, provider credentials, D1 binding, or media binding.
- `[index.ts:invoke]` — Signs every internal request via `imageQueueRequest('https://forma.internal', env.IMAGE_QUEUE_SECRET, action, body)` and throws `new Error(\`ordinary_image_delivery_${response.status}\`)` when `!response.ok`.
- `[index.ts:default.scheduled]` — Calls `env.IMAGE_JOBS.sendBatch` only when `jobs.length` is non-zero, wrapping each item as `{ body }`.
- `[index.ts:default.queue]` — Processes `batch.messages` sequentially; calls `message.ack()` only on `invoke(env, 'run', ...)` success, and catches any error to call `message.retry({ delaySeconds: 60 })` without rethrowing.
- `[wrangler.example.jsonc:workers_dev]` — Public `workers.dev` endpoint is disabled (`workers_dev: false`).
- `[wrangler.example.jsonc:queues.consumers]` — Consumer concurrency and batch size are constrained to `max_batch_size: 1`, `max_concurrency: 1`, `max_retries: 3`, with dead-letter queue `"forma-ordinary-images-dead"`.

## Side Effects
- `[index.ts:invoke]` — Sends an HMAC-SHA256-signed POST request to `https://forma.internal/api/internal/ordinary-images/{action}` (`'sweep'` or `'run'`) over the `env.APP` service binding.
- `[index.ts:default.scheduled]` — Invokes `APP.fetch` (`sweep`) and, when jobs are returned, enqueues them onto Cloudflare Queue `IMAGE_JOBS` via `env.IMAGE_JOBS.sendBatch`.
- `[index.ts:default.queue]` — Invokes `APP.fetch` (`run`) per message and mutates Cloudflare Queue message delivery state via `message.ack()` or `message.retry({ delaySeconds: 60 })`.

## Verification
- Run: `pnpm test`
