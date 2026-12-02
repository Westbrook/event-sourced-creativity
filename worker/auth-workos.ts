import type { WorkerEnv } from "./runtime.ts";

export const SESSION_COOKIE_NAME = "__Host-forma-session";
export const OAUTH_STATE_COOKIE_NAME = "__Host-forma-oauth-state";
export const IMPERSONATION_COOKIE_HOST_NAME = "__Host-forma-impersonation";
export const PROJECT_CONTEXT_COOKIE_HOST_NAME = "__Host-forma-project-context";

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const DEFAULT_WORKOS_ISSUER = "https://api.workos.com";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export type SessionTokenPayload = {
  sid: string;
  sub: string;
  email: string;
  name: string;
  sv: number;
  exp: number;
  kid: string;
};

export type VerifiedWorkosSession = {
  userId: string;
  email: string;
  displayName: string;
  source: "forma-session";
  sessionId: string;
  sessionVersion: number;
};

export function isStandaloneAuthMode(env: WorkerEnv): boolean {
  return (
    env.FORMA_AUTH_MODE === "standalone" ||
    Boolean(env.FORMA_WORKOS_CLIENT_ID?.trim()) ||
    Boolean(env.FORMA_AUTH_SIGNING_KEYS?.trim())
  );
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

function base64UrlDecode(value: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/u.test(value)) return null;
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return base64UrlEncode(new Uint8Array(digest));
}

function randomBase64Url(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export function cookieFromRequest(request: Request, name: string): string {
  const raw = request.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) return trimmed.slice(name.length + 1);
  }
  return "";
}

export function validateReturnTo(raw: string | null | undefined, origin: string): string {
  if (!raw) return "/projects";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) return "/projects";
  try {
    const resolved = new URL(trimmed, origin);
    if (resolved.origin !== origin) return "/projects";
    if (resolved.pathname.startsWith("/api/auth")) return "/projects";
    return `${resolved.pathname}${resolved.search}`;
  } catch {
    return "/projects";
  }
}

export function parseAuthSigningKeys(env: WorkerEnv): { activeKid: string; keys: Record<string, string> } | null {
  const raw = env.FORMA_AUTH_SIGNING_KEYS?.trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const keys: Record<string, string> = {};
    for (const [kid, secret] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof secret === "string" && secret.length >= 32 && /^[A-Za-z0-9._-]{1,32}$/u.test(kid)) {
        keys[kid] = secret;
      }
    }
    const kids = Object.keys(keys);
    if (!kids.length) return null;
    const requested = env.FORMA_AUTH_SIGNING_KEY_VERSION?.trim();
    const activeKid = requested && Object.hasOwn(keys, requested) ? requested : kids[0];
    return { activeKid, keys };
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signSessionToken(
  payload: Omit<SessionTokenPayload, "kid">,
  env: WorkerEnv,
): Promise<string> {
  const keyRing = parseAuthSigningKeys(env);
  if (!keyRing) throw new Error("auth_signing_keys_unconfigured");
  const full: SessionTokenPayload = { ...payload, kid: keyRing.activeKid };
  const encodedPayload = base64UrlEncode(encoder.encode(JSON.stringify(full)));
  const key = await importHmacKey(keyRing.keys[keyRing.activeKid]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(encodedPayload));
  return `${encodedPayload}.${base64UrlEncode(new Uint8Array(signature))}`;
}

export async function verifySessionToken(
  token: string,
  env: WorkerEnv,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<SessionTokenPayload | null> {
  if (!token || token.length > 4096) return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || token.indexOf(".", dot + 1) !== -1) return null;
  const encodedPayload = token.slice(0, dot);
  const encodedSig = token.slice(dot + 1);
  const payloadBytes = base64UrlDecode(encodedPayload);
  const sigBytes = base64UrlDecode(encodedSig);
  if (!payloadBytes || !sigBytes) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(decoder.decode(payloadBytes));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const p = parsed as Record<string, unknown>;
  if (
    typeof p.sid !== "string" ||
    typeof p.sub !== "string" ||
    typeof p.email !== "string" ||
    typeof p.name !== "string" ||
    typeof p.kid !== "string" ||
    typeof p.sv !== "number" ||
    !Number.isSafeInteger(p.sv) ||
    p.sv < 1 ||
    typeof p.exp !== "number" ||
    !Number.isSafeInteger(p.exp) ||
    p.exp <= nowSeconds
  ) {
    return null;
  }

  const keyRing = parseAuthSigningKeys(env);
  if (!keyRing || !Object.hasOwn(keyRing.keys, p.kid)) return null;
  const key = await importHmacKey(keyRing.keys[p.kid]);
  const valid = await crypto.subtle.verify("HMAC", key, sigBytes, encoder.encode(encodedPayload));
  if (!valid) return null;

  return {
    sid: p.sid,
    sub: p.sub,
    email: p.email.toLowerCase(),
    name: p.name,
    sv: p.sv,
    exp: p.exp,
    kid: p.kid,
  };
}

export async function resolveWorkosSession(
  request: Request,
  env: WorkerEnv,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<VerifiedWorkosSession | null> {
  const token = cookieFromRequest(request, SESSION_COOKIE_NAME);
  if (!token) return null;
  const verified = await verifySessionToken(token, env, nowSeconds);
  if (!verified) return null;
  return {
    userId: verified.sub,
    email: verified.email,
    displayName: verified.name || verified.email.split("@")[0] || "Forma user",
    source: "forma-session",
    sessionId: verified.sid,
    sessionVersion: verified.sv,
  };
}

function buildCookieHeader(name: string, value: string, maxAgeSeconds: number, requestUrl: URL): string {
  const secure = requestUrl.protocol === "https:" ? "; Secure" : "";
  const cookieName = requestUrl.protocol === "https:" ? name : name.replace(/^__Host-/u, "");
  return `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

export function clearSessionCookies(requestUrl: URL): string[] {
  return [
    buildCookieHeader(SESSION_COOKIE_NAME, "", 0, requestUrl),
    buildCookieHeader(IMPERSONATION_COOKIE_HOST_NAME, "", 0, requestUrl),
    buildCookieHeader(PROJECT_CONTEXT_COOKIE_HOST_NAME, "", 0, requestUrl),
    "forma_impersonation=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
    "forma_project_context=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
  ];
}

function renderAccessDeniedHtml(title: string, message: string): Response {
  const escape = (v: string) =>
    v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escape(title)} — Forma</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; min-height: 100vh; display: grid; place-items: center; background: #faf9f6; color: #1a1917; padding: 24px; }
    main { max-width: 460px; background: #ffffff; border: 1px solid #e4e1d9; border-radius: 12px; padding: 28px; }
    h1 { font-size: 1.25rem; margin: 0 0 12px; }
    p { line-height: 1.5; margin: 0 0 20px; color: #4a4843; }
    a { display: inline-block; padding: 10px 16px; border-radius: 8px; background: #1a1917; color: #ffffff; text-decoration: none; font-size: 0.92rem; }
  </style>
</head>
<body>
  <main>
    <h1>${escape(title)}</h1>
    <p>${escape(message)}</p>
    <a href="/marketing">Return to Forma</a>
  </main>
</body>
</html>`;
  return new Response(html, {
    status: 403,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, no-store",
    },
  });
}

export async function handleAuthLogin(request: Request, env: WorkerEnv): Promise<Response> {
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { allow: "GET" } });
  const url = new URL(request.url);
  const clientId = env.FORMA_WORKOS_CLIENT_ID?.trim();
  if (!clientId) {
    return Response.json({ error: "auth_provider_unconfigured" }, { status: 503, headers: { "cache-control": "private, no-store" } });
  }
  const returnTo = validateReturnTo(url.searchParams.get("returnTo"), url.origin);
  const state = randomBase64Url(32);
  const pkceVerifier = randomBase64Url(32);
  const codeChallenge = await sha256Base64Url(pkceVerifier);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + OAUTH_STATE_TTL_MS).toISOString();

  await env.DB.prepare(
    `INSERT INTO auth_oauth_states (state_hash, pkce_verifier, return_to, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(await sha256Hex(state), pkceVerifier, returnTo, now.toISOString(), expiresAt)
    .run();

  const issuer = (env.FORMA_WORKOS_ISSUER?.trim() || DEFAULT_WORKOS_ISSUER).replace(/\/+$/u, "");
  const redirectUri = env.FORMA_WORKOS_REDIRECT_URI?.trim() || `${url.origin}/api/auth/callback`;
  const authorizeUrl = new URL(`${issuer}/user_management/authorize`);
  authorizeUrl.searchParams.set("client_id", clientId);
  authorizeUrl.searchParams.set("provider", "authkit");
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("state", state);
  authorizeUrl.searchParams.set("code_challenge", codeChallenge);
  authorizeUrl.searchParams.set("code_challenge_method", "S256");

  const headers = new Headers({
    location: authorizeUrl.toString(),
    "cache-control": "private, no-store",
  });
  headers.append("set-cookie", buildCookieHeader(OAUTH_STATE_COOKIE_NAME, state, 600, url));
  return new Response(null, { status: 302, headers });
}

export async function handleAuthCallback(
  request: Request,
  env: WorkerEnv,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { allow: "GET" } });
  const url = new URL(request.url);
  const code = url.searchParams.get("code")?.trim() ?? "";
  const state = url.searchParams.get("state")?.trim() ?? "";
  const cookieState =
    cookieFromRequest(request, OAUTH_STATE_COOKIE_NAME) ||
    cookieFromRequest(request, OAUTH_STATE_COOKIE_NAME.replace(/^__Host-/u, ""));

  if (!code || !state || !cookieState || state !== cookieState) {
    return renderAccessDeniedHtml("Sign-in expired", "Your sign-in request expired or could not be verified. Start sign-in again.");
  }

  const stateHash = await sha256Hex(state);
  const nowIso = new Date().toISOString();
  const stateRow = await env.DB.prepare(
    `SELECT pkce_verifier, return_to, expires_at FROM auth_oauth_states WHERE state_hash = ?`,
  )
    .bind(stateHash)
    .first<{ pkce_verifier: string; return_to: string; expires_at: string }>();

  await env.DB.prepare(`DELETE FROM auth_oauth_states WHERE state_hash = ?`).bind(stateHash).run();

  if (!stateRow || stateRow.expires_at <= nowIso) {
    return renderAccessDeniedHtml("Sign-in expired", "Your sign-in link has expired. Please try signing in again.");
  }

  const clientId = env.FORMA_WORKOS_CLIENT_ID?.trim();
  const apiKey = env.FORMA_WORKOS_API_KEY?.trim();
  if (!clientId || !apiKey) {
    return Response.json({ error: "auth_provider_unconfigured" }, { status: 503, headers: { "cache-control": "private, no-store" } });
  }

  const issuer = (env.FORMA_WORKOS_ISSUER?.trim() || DEFAULT_WORKOS_ISSUER).replace(/\/+$/u, "");
  const exchangeResponse = await fetcher(`${issuer}/user_management/authenticate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: apiKey,
      grant_type: "authorization_code",
      code,
      code_verifier: stateRow.pkce_verifier,
    }),
  });

  if (!exchangeResponse.ok) {
    console.warn(JSON.stringify({ event: "auth.deny", reason: "workos_exchange_failed", status: exchangeResponse.status }));
    return renderAccessDeniedHtml("Sign-in failed", "Authentication could not be completed. Please try again.");
  }

  const body = (await exchangeResponse.json()) as {
    user?: { id?: string; email?: string; first_name?: string | null; last_name?: string | null };
  };
  const userId = body.user?.id?.trim() ?? "";
  const email = body.user?.email?.trim().toLowerCase() ?? "";
  if (!userId || !email) {
    return renderAccessDeniedHtml("Sign-in failed", "The identity provider did not return a verified account.");
  }

  const displayName = [body.user?.first_name, body.user?.last_name].filter(Boolean).join(" ").trim() || email.split("@")[0];

  // Invite-only cohort admission check when FORMA_PILOT_COHORT_ID is active
  const restrictedCohort = env.FORMA_PILOT_COHORT_ID?.trim() ?? "";
  const breakglass = new Set(
    (env.FORMA_ADMIN_EMAILS ?? "")
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean),
  );
  if (restrictedCohort && !breakglass.has(email)) {
    const participant = await env.DB.prepare(
      `SELECT participant.participant_id
       FROM pilot_cohorts cohort
       JOIN organizations organization ON organization.organization_id = cohort.organization_id AND organization.status = 'active'
       JOIN pilot_participants participant ON participant.cohort_id = cohort.cohort_id AND participant.organization_id = cohort.organization_id
       WHERE cohort.organization_id = (SELECT selected.organization_id FROM pilot_cohorts selected WHERE selected.cohort_id = ?)
         AND cohort.status IN ('active', 'paused') AND cohort.starts_at <= ? AND cohort.ends_at > ?
         AND participant.email_normalized = ? AND participant.status = 'active' AND participant.revoked_at IS NULL
         AND (participant.user_id IS NULL OR participant.user_id = ?)
       LIMIT 1`,
    )
      .bind(restrictedCohort, nowIso, nowIso, email, userId)
      .first();
    if (!participant) {
      console.warn(JSON.stringify({ event: "auth.deny", reason: "pilot_participant_required", route: "/api/auth/callback" }));
      return renderAccessDeniedHtml(
        "Invite required",
        "Forma is currently open to an invite-only cohort. Contact your workspace administrator to request access.",
      );
    }
  }

  // Upsert user row and read current session_version
  const existing = await env.DB.prepare(`SELECT user_id, session_version FROM users WHERE user_id = ?`)
    .bind(userId)
    .first<{ user_id: string; session_version?: number }>();

  let sessionVersion = 1;
  if (!existing) {
    const role = breakglass.has(email) ? "admin" : "creator";
    await env.DB.prepare(
      `INSERT INTO users (user_id, email, display_name, role, session_version, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?)`,
    )
      .bind(userId, email, displayName, role, nowIso, nowIso)
      .run();
  } else {
    sessionVersion = Number(existing.session_version ?? 1) || 1;
    await env.DB.prepare(`UPDATE users SET email = ?, display_name = ?, updated_at = ? WHERE user_id = ?`)
      .bind(email, displayName, nowIso, userId)
      .run();
  }

  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const sessionToken = await signSessionToken(
    { sid: randomBase64Url(24), sub: userId, email, name: displayName, sv: sessionVersion, exp },
    env,
  );

  const headers = new Headers({
    location: new URL(validateReturnTo(stateRow.return_to, url.origin), url.origin).toString(),
    "cache-control": "private, no-store",
  });
  headers.append("set-cookie", buildCookieHeader(SESSION_COOKIE_NAME, sessionToken, SESSION_TTL_SECONDS, url));
  headers.append("set-cookie", buildCookieHeader(OAUTH_STATE_COOKIE_NAME, "", 0, url));
  return new Response(null, { status: 302, headers });
}

export async function handleAuthLogout(request: Request, env: WorkerEnv): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  const url = new URL(request.url);
  const session = await resolveWorkosSession(request, env);
  if (session) {
    const nowIso = new Date().toISOString();
    await env.DB.prepare(`UPDATE users SET session_version = COALESCE(session_version, 1) + 1, updated_at = ? WHERE user_id = ?`)
      .bind(nowIso, session.userId)
      .run();
    await env.DB.prepare(
      `UPDATE impersonation_sessions SET status = 'ended', ended_at = ? WHERE actor_user_id = ? AND status = 'active'`,
    )
      .bind(nowIso, session.userId)
      .run()
      .catch(() => undefined);
  }
  const headers = new Headers({ "cache-control": "private, no-store", "content-type": "application/json; charset=utf-8" });
  for (const cookie of clearSessionCookies(url)) headers.append("set-cookie", cookie);
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
}

export async function sweepExpiredOauthStates(env: WorkerEnv): Promise<void> {
  await env.DB.prepare(`DELETE FROM auth_oauth_states WHERE expires_at <= ?`)
    .bind(new Date().toISOString())
    .run()
    .catch(() => undefined);
}
