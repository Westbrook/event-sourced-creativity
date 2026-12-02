# Verification Runner Helpers

## Overview
Standalone Node test-runner preload hook and POSIX shell wrapper that register source-import resolution for output verification tests and execute the video, storyboard, 3D model, and output-control verification suites.

## Interface
- `[register-source.mjs:top-level]` Node `--import` preload module (no exports) that calls `registerOutputSourceImports()` from `../tests/output-execution-test-helpers.mjs`.
- `[run-video-controls.sh:entrypoint]` POSIX shell script (`#!/bin/sh`, no CLI flags) that sets `FORMA_SOURCE_ROOT` and executes `node --import ./verification/register-source.mjs --experimental-transform-types --test` across 13 video, storyboard, 3D model, and output-control test globs/files under `tests/`.

## Invariants
- `[run-video-controls.sh:set -eu]` Exits immediately on command failure (`-e`) or unset variable expansion (`-u`), and anchors working directory to the repository root via `cd "$(dirname "$0")/.."`.

## Side Effects
- `[register-source.mjs:top-level]` Registers custom Node module/source import hooks in the current process via `registerOutputSourceImports()`.
- `[run-video-controls.sh:entrypoint]` Changes working directory to the repository root, exports `FORMA_SOURCE_ROOT="$PWD"`, and replaces the shell process (`exec`) with `node --test` executing the listed test suites.

## Verification
- Run: `pnpm test`
