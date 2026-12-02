# Media

## Overview
Client-side WebP still-cover extraction, server-verified cover fetching/uploading, and live render-completion warming for MP4 video artifacts.

## Interface
- `[video-cover.ts:warmCompletedVideoCovers]` Exported function warming covers for `DocumentRenderCompleted` events where `payload.artifact_kind === "video"` and `payload.media_url` is a string, retrying up to 2 times when `retry` is `true`.
- `[video-cover.ts:captureVideoCover]` Exported async function `(blob: Blob, signal: AbortSignal) => Promise<Blob>` that decodes a video off-DOM and encodes a WebP frame (quality `0.82`) scaled within `VIDEO_COVER_MAX_EDGE`.
- `[video-cover.ts:ensureVideoCover]` Exported function `(source: string) => Promise<{ blob: Blob | null; retry: boolean }>` that fetches an existing WebP cover or captures, uploads, and re-fetches the server-retained cover.

## Invariants
- `[video-cover.ts:warmCompletedVideoCovers]` No-ops when `typeof HTMLVideoElement === "undefined"`; ignores events unless `type === "DocumentRenderCompleted"`, `payload.artifact_kind === "video"`, and `typeof payload.media_url === "string"`.
- `[video-cover.ts:ensureVideoCover]` Keeps no success cache so each mount rechecks server authorization and source identity, while deduplicating in-flight calls per source via `pending` Map and serializing decodes/uploads via `captureTail`.
- `[video-cover.ts:ensureVideoCover]` Returns `{ blob: null, retry: false }` if `videoCoverUrl(source)` is falsy; only captures/uploads after HTTP `404` with `x-video-cover-writable === "1"` and 64-hex lowercase `x-video-source-sha256`; rechecks cover endpoint after waiting in `captureTail`.
- `[video-cover.ts:ensureVideoCover]` Enforces a 45,000 ms `AbortController` timeout, video `content-type === "video/mp4"`, `MAX_VIDEO_BYTES` (`64_000_000`) download cap via `readBytes`, exact SHA-256 digest equality against `x-video-source-sha256` before decoding, and re-fetches cover after `POST` to return the server's retained winner.
- `[video-cover.ts:readCover]` Rejects responses with `content-type !== "image/webp"`, byte size `> VIDEO_COVER_MAX_BYTES`, or invalid bytes failing `inspectVideoCover`.
- `[video-cover.ts:captureVideoCover]` Checks `signal.throwIfAborted()`; requires non-zero `videoWidth`/`videoHeight` and finite positive `duration` (`"video_cover_dimensions"`); seeks to `Math.min(1, video.duration * 0.1)`; rejects non-WebP or oversized (`> VIDEO_COVER_MAX_BYTES`) blobs (`"video_cover_webp_unavailable"`); verifies bytes via `inspectVideoCover`; always cleans up `<video>` and revokes object URL in `finally`.

## Side Effects
- `[video-cover.ts:ensureVideoCover]` Issues same-origin `no-store` `fetch` `GET` requests to cover and video URLs and `fetch` `POST` (`image/webp` with `x-video-source-sha256`) to cover URL; sets/clears 45,000 ms timeout; mutates module-level `pending` Map and `captureTail` promise chain.
- `[video-cover.ts:captureVideoCover]` Creates detached `<video>` and `<canvas>` DOM elements, allocates and revokes a Blob URL via `URL.createObjectURL`/`URL.revokeObjectURL`, and attaches/removes `loadeddata`, `seeked`, `error`, and `abort` listeners.
- `[video-cover.ts:warmCompletedVideoCovers]` Schedules retry timers with `setTimeout` (5,000 ms and 10,000 ms) and triggers `ensureVideoCover` network/decode work.

## Verification
- Run: `pnpm test`
