# Companion Workers (`workers`)

## Overview
Auxiliary Cloudflare Worker entrypoints and example Wrangler configurations that run alongside the primary Forma Worker to isolate creation-provider execution and ordinary-image queue processing.

## Subdirectories & Boundaries
- `creation-provider`: [./creation-provider/EGM.md](./creation-provider/EGM.md) - Re-export entrypoint and example Wrangler config for `still-creation-provider` (Workers AI, Vectorize, and D1 state bindings; delegates runtime handling to `../../worker/creation-provider-service.ts`).
- `ordinary-image-queue`: [./ordinary-image-queue/EGM.md](./ordinary-image-queue/EGM.md) - Cron-triggered and queue-consuming worker (`forma-ordinary-image-queue`) that sweeps and dispatches ordinary-image jobs via signed `APP` service-binding requests with no public HTTP ingress.
