import {
  ExecutionBudget,
  sanitizeUsage,
  summarizeProviderPasses,
  type ProviderPassSummary,
} from './engine/async.ts';

/** One request budget shared by preparation, assessment, enrichment and repair. */
export class DecisionBudget extends ExecutionBudget {
  constructor(startedAt = Date.now(), timeoutMs = 10_000, signal?: AbortSignal, now: () => number = () => Date.now()) {
    super(startedAt, timeoutMs, signal, now);
  }
}

/** Retain numeric provider accounting only, never arbitrary provider metadata. */
export const decisionUsage = sanitizeUsage;

export function decisionProviderSummary(passes: ProviderPassSummary[]) {
  return summarizeProviderPasses('jev-latest', passes);
}
