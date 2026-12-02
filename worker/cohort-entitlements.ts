import type { WorkerEnv } from "./runtime.ts";

/**
 * Matches an actor ID against an environment allowlist.
 * Supports explicit comma-separated user IDs (for canarying and unit tests)
 * as well as `"cohort"` when `FORMA_PILOT_COHORT_ID` is configured (delegating
 * admission to active D1 `pilot_participants` so inviting a user never requires
 * a Worker redeploy). Wildcard `"*"` is intentionally not accepted.
 */
export function envAllowlistMatches(raw: string | undefined, actorId: string, env?: WorkerEnv): boolean {
  if (!actorId) return false;
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return false;
  if (trimmed === "cohort") {
    return Boolean((env?.FORMA_PILOT_COHORT_ID ?? "").trim());
  }
  return trimmed.split(",").map((value) => value.trim()).filter(Boolean).includes(actorId);
}

/**
 * Resolves the set of eligible actor user IDs for background Cron pipelines.
 * When `explicitAllowlist` is `"cohort"` and `FORMA_PILOT_COHORT_ID` is set,
 * resolves active members from D1 `pilot_participants` joined to `users` so
 * inviting a new cohort member never requires a Worker redeploy.
 */
export async function resolveCohortUserIds(env: WorkerEnv, explicitAllowlist: string | undefined): Promise<string[]> {
  const trimmed = (explicitAllowlist ?? "").trim();
  if (!trimmed) return [];
  if (trimmed !== "cohort") {
    return [...new Set(trimmed.split(",").map((value) => value.trim()).filter(Boolean))];
  }
  const cohortId = (env.FORMA_PILOT_COHORT_ID ?? "").trim();
  if (!cohortId) return [];
  try {
    const rows = await env.DB.prepare(
      `SELECT DISTINCT u.user_id AS user_id
       FROM users u
       JOIN pilot_participants p ON lower(u.email) = lower(p.email)
       WHERE p.cohort_id = ? AND p.status = 'active'
       ORDER BY u.user_id`,
    ).bind(cohortId).all<{ user_id: string }>();
    return (rows.results ?? []).map((row) => String(row.user_id ?? "")).filter(Boolean);
  } catch {
    return [];
  }
}
