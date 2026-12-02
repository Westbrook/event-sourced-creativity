import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  SESSION_COOKIE_NAME,
  handleAuthCallback,
  handleAuthLogin,
  handleAuthLogout,
  resolveWorkosSession,
  signSessionToken,
  validateReturnTo,
  verifySessionToken,
} from "../worker/auth-workos.ts";
import { resolveIdentity } from "../worker/principal-request-core.ts";
import { imageQueueRequest, verifyImageQueueRequest } from "../worker/ordinary-image-queue-protocol.ts";
import { envAllowlistMatches, resolveCohortUserIds } from "../worker/cohort-entitlements.ts";
import { isNativeRetainedSource } from "../worker/native-retained-text-custody.ts";
import workerEntry from "../worker/index.ts";
import type { WorkerEnv } from "../worker/runtime.ts";
import { migrateLocalDatabase, readLocalMigrations } from "../scripts/lib/local-migrations.mjs";

function makeD1(sqlite: DatabaseSync): D1Database {
  const wrap = (sql: string, params: unknown[] = []): D1PreparedStatement => ({
    bind: (...next: unknown[]) => wrap(sql, next),
    first: async <T = Record<string, unknown>>() => {
      const row = sqlite.prepare(sql).get(...(params as never[])) as T | undefined;
      return row ?? null;
    },
    all: async <T = Record<string, unknown>>() => ({
      results: sqlite.prepare(sql).all(...(params as never[])) as T[],
      success: true,
      meta: {},
    }),
    run: async <T = unknown>() => {
      const info = sqlite.prepare(sql).run(...(params as never[]));
      return { results: [] as T[], success: true, meta: { changes: Number(info.changes ?? 0) } };
    },
  });
  return {
    prepare: (sql: string) => wrap(sql),
    batch: async <T = unknown>(statements: D1PreparedStatement[]) => {
      const results: D1Result<T>[] = [];
      for (const stmt of statements) {
        const res = await stmt.all<T>();
        results.push(res);
      }
      return results;
    },
  };
}

function makeFreshEnv(overrides: Partial<WorkerEnv> = {}): { sqlite: DatabaseSync; env: WorkerEnv } {
  const sqlite = new DatabaseSync(":memory:");
  const migrations = readLocalMigrations("./drizzle");
  migrateLocalDatabase(sqlite, { migrations, dryRun: false });
  const env: WorkerEnv = {
    DB: makeD1(sqlite),
    MEDIA: {} as R2Bucket,
    ASSETS: { fetch: async () => new Response("<html><body><forma-shell></forma-shell></body></html>", { headers: { "content-type": "text/html; charset=utf-8" } }) },
    FORMA_AUTH_MODE: "standalone",
    FORMA_RUNTIME_ENSURE_SCHEMA: "false",
    FORMA_WORKOS_CLIENT_ID: "client_test_123",
    FORMA_WORKOS_API_KEY: "sk_test_1234567890",
    FORMA_AUTH_SIGNING_KEYS: JSON.stringify({
      v1: "a".repeat(64),
      v2: "b".repeat(64),
    }),
    FORMA_AUTH_SIGNING_KEY_VERSION: "v2",
    ...overrides,
  };
  return { sqlite, env };
}

test("validateReturnTo rejects open redirects and auth loops", () => {
  const origin = "https://forma.example.com";
  assert.equal(validateReturnTo("/canvas?view=grid", origin), "/canvas?view=grid");
  assert.equal(validateReturnTo("https://evil.example.com/phish", origin), "/projects");
  assert.equal(validateReturnTo("//evil.example.com/phish", origin), "/projects");
  assert.equal(validateReturnTo("/api/auth/callback", origin), "/projects");
  assert.equal(validateReturnTo("", origin), "/projects");
});

test("session tokens support versioned HMAC key rotation and reject expired/tampered tokens", async () => {
  const { env } = makeFreshEnv({ FORMA_AUTH_SIGNING_KEY_VERSION: "v1" });
  const now = Math.floor(Date.now() / 1000);
  const v1Token = await signSessionToken(
    { sid: "sid_1", sub: "user_workos_1", email: "alice@example.com", name: "Alice", sv: 1, exp: now + 3600 },
    env,
  );
  // Rotate active key to v2 while retaining v1 in key ring
  const rotatedEnv = { ...env, FORMA_AUTH_SIGNING_KEY_VERSION: "v2" };
  const verified = await verifySessionToken(v1Token, rotatedEnv, now);
  assert.ok(verified);
  assert.equal(verified.kid, "v1");
  assert.equal(verified.sub, "user_workos_1");

  // Expired token rejected
  assert.equal(await verifySessionToken(v1Token, rotatedEnv, now + 3601), null);
  // Tampered token rejected
  assert.equal(await verifySessionToken(`${v1Token}x`, rotatedEnv, now), null);
});

test("standalone mode strictly ignores inbound oai-authenticated-user-* headers and gates localhost bypass", async () => {
  const { env } = makeFreshEnv();
  const spoofed = new Request("https://forma.example.com/api/session", {
    headers: {
      "oai-authenticated-user-id": "admin-spoof",
      "oai-authenticated-user-email": "admin@example.com",
    },
  });
  assert.equal(await resolveIdentity(spoofed, env), null);

  // Localhost rejected without explicit FORMA_DEV_LOCAL_AUTH=true
  const localNoFlag = new Request("http://localhost:5173/api/session");
  assert.equal(await resolveIdentity(localNoFlag, env), null);

  // Localhost allowed only with explicit FORMA_DEV_LOCAL_AUTH=true
  const localWithFlag = await resolveIdentity(localNoFlag, { ...env, FORMA_DEV_LOCAL_AUTH: "true" });
  assert.equal(localWithFlag?.source, "local-development");
});

test("WorkOS login, callback, session verification, and logout session_version revocation work end-to-end", async () => {
  const { sqlite, env } = makeFreshEnv({ FORMA_ADMIN_EMAILS: "owner@example.com" });

  // 1. Login redirects to WorkOS AuthKit with PKCE and stores state in D1
  const loginRes = await handleAuthLogin(new Request("https://forma.example.com/api/auth/login?returnTo=/canvas"), env);
  assert.equal(loginRes.status, 302);
  const location = new URL(loginRes.headers.get("location") ?? "");
  assert.equal(location.pathname, "/user_management/authorize");
  assert.equal(location.searchParams.get("code_challenge_method"), "S256");
  const state = location.searchParams.get("state") ?? "";
  assert.ok(state.length > 20);
  const stateCookie = loginRes.headers.get("set-cookie") ?? "";
  assert.match(stateCookie, /__Host-forma-oauth-state=/);

  // 2. Callback exchanges code, creates user, and sets __Host-forma-session
  const fakeFetch: typeof fetch = async () =>
    Response.json({
      user: { id: "user_workos_42", email: "owner@example.com", first_name: "Westbrook", last_name: "Johnson" },
    });
  const callbackReq = new Request(
    `https://forma.example.com/api/auth/callback?code=auth_code_1&state=${encodeURIComponent(state)}`,
    { headers: { cookie: `__Host-forma-oauth-state=${state}` } },
  );
  const callbackRes = await handleAuthCallback(callbackReq, env, fakeFetch);
  assert.equal(callbackRes.status, 302);
  assert.equal(callbackRes.headers.get("location"), "https://forma.example.com/canvas");
  const sessionCookie = (callbackRes.headers.get("set-cookie") ?? "").match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`))?.[1] ?? "";
  assert.ok(sessionCookie.length > 20);

  // 3. Session resolves via resolveWorkosSession & resolveIdentity
  const authedReq = new Request("https://forma.example.com/api/session", {
    headers: { cookie: `${SESSION_COOKIE_NAME}=${sessionCookie}` },
  });
  const resolved = await resolveWorkosSession(authedReq, env);
  assert.equal(resolved?.userId, "user_workos_42");
  assert.equal(resolved?.source, "forma-session");
  assert.equal(resolved?.sessionVersion, 1);

  // 4. Logout increments users.session_version and clears cookies
  const logoutRes = await handleAuthLogout(
    new Request("https://forma.example.com/api/auth/logout", {
      method: "POST",
      headers: { cookie: `${SESSION_COOKIE_NAME}=${sessionCookie}`, origin: "https://forma.example.com" },
    }),
    env,
  );
  assert.equal(logoutRes.status, 200);
  const row = sqlite.prepare("SELECT session_version FROM users WHERE user_id = ?").get("user_workos_42") as { session_version: number };
  assert.equal(row.session_version, 2);
});

test("standalone worker enforces fail-closed CSRF and blocks public /api/internal/ordinary-images/* ingress", async () => {
  const { env } = makeFreshEnv();
  const ctx = { waitUntil: () => undefined };

  // Public ingress to /api/internal/ordinary-images/sweep must 404
  const publicInternal = await workerEntry.fetch(
    new Request("https://forma.example.com/api/internal/ordinary-images/sweep", { method: "POST" }),
    env,
    ctx,
  );
  assert.equal(publicInternal.status, 404);

  // Mutating /api/* with missing Origin and non-same-origin Sec-Fetch-Site must fail closed with 403
  const missingOrigin = await workerEntry.fetch(
    new Request("https://forma.example.com/api/auth/logout", { method: "POST" }),
    env,
    ctx,
  );
  assert.equal(missingOrigin.status, 403);

  // Unauthenticated HTML navigation redirects 302 to /api/auth/login?returnTo=...
  const htmlNav = await workerEntry.fetch(
    new Request("https://forma.example.com/canvas", { headers: { accept: "text/html" } }),
    env,
    ctx,
  );
  assert.equal(htmlNav.status, 302);
  assert.equal(htmlNav.headers.get("location"), "https://forma.example.com/api/auth/login?returnTo=%2Fcanvas");
});

test("ordinary-image-queue protocol supports dual-secret rotation and dlq action", async () => {
  const oldSecret = "1".repeat(32);
  const newSecret = "2".repeat(32);
  const req = await imageQueueRequest("https://forma.internal", oldSecret, "dlq", {
    jobId: "job_1",
    queueName: "forma-ordinary-images-dead",
    attempts: 3,
  });
  const verified = await verifyImageQueueRequest(req, [newSecret, oldSecret]);
  assert.deepEqual(verified, { jobId: "job_1", queueName: "forma-ordinary-images-dead", attempts: 3 });
});

test("0079_still_semantic_index.sql scopes all 27 policy triggers with WHERE predicates", () => {
  const sql = readFileSync(resolve(process.cwd(), "drizzle/0079_still_semantic_index.sql"), "utf8");
  assert.doesNotMatch(sql, /SET invalidated=1,index_version=index_version\+1;/);
  const policyTriggers = sql.match(/CREATE TRIGGER IF NOT EXISTS creation_index_policy_/g) ?? [];
  assert.equal(policyTriggers.length, 27);
});

test("D1 cohort entitlements resolve active pilot_participants without wildcard rollout", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`
    CREATE TABLE users (user_id TEXT PRIMARY KEY, email TEXT NOT NULL);
    CREATE TABLE pilot_participants (cohort_id TEXT NOT NULL, email TEXT NOT NULL, status TEXT NOT NULL);
    INSERT INTO users (user_id, email) VALUES ('u_active', 'a@example.com'), ('u_paused', 'b@example.com'), ('u_other', 'c@example.com');
    INSERT INTO pilot_participants (cohort_id, email, status) VALUES
      ('cohort-1', 'a@example.com', 'active'),
      ('cohort-1', 'b@example.com', 'revoked'),
      ('cohort-2', 'c@example.com', 'active');
  `);
  const db = makeD1(sqlite);
  const env = { DB: db, FORMA_PILOT_COHORT_ID: "cohort-1" } as unknown as WorkerEnv;
  assert.equal(envAllowlistMatches("*", "u_active", env), false);
  assert.equal(envAllowlistMatches("cohort", "u_active", env), true);
  assert.equal(envAllowlistMatches("cohort", "u_active", { DB: db } as unknown as WorkerEnv), false);
  assert.equal(envAllowlistMatches("u_active,u_other", "u_other", env), true);
  assert.deepEqual(await resolveCohortUserIds(env, "cohort"), ["u_active"]);
  assert.deepEqual(await resolveCohortUserIds(env, "u_other,u_active"), ["u_other", "u_active"]);
  assert.equal(isNativeRetainedSource("forma-session"), true);
  assert.equal(isNativeRetainedSource("openai-workspace"), true);
  assert.equal(isNativeRetainedSource("local-development"), false);
});
