/** Pure, zero-import recommendation core: distribution validation, emphasis, coherence, slot/width fitting, and PII-free trace. */

export type DistributionQuestion =
  | { type: 'noul'; instructions: string }
  | { type: 'score'; instructions: string; criteria: string[] }
  | { type: 'choice'; instructions: string; criteria: Record<string, string> };

export type DistributionAnswer = {
  type?: string;
  score?: number;
  confidence?: number;
  noul?: number;
  choice?: string;
  probabilities?: Record<string, number>;
};

export type DistributionQuality = 'valid' | 'degraded' | 'unusable';

export type InspectedDistribution = {
  status: 'Answered' | 'Missing answer' | 'Invalid answer';
  quality: DistributionQuality;
  score?: number;
  confidence?: number;
  noul?: number;
  choice?: string;
  probabilities?: Record<string, number>;
  warnings: string[];
};

// Accommodate rounded provider probabilities without repairing malformed answers.
export const ANSWER_TOLERANCE = { distributionSum: 0.02, expectedScore: 0.03, equality: 1e-9 };

const bounded = (value: unknown, maximum: number): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= maximum ? value : undefined;

const validNumber = (value: unknown, maximum = 1): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= maximum;

const meets = (value: number, minimum: number) => value + ANSWER_TOLERANCE.equality >= minimum;

/** Validate discrete score, choice, or noul probability distributions without normalizing malformed inputs. */
export function inspectDistribution(question: DistributionQuestion, answer?: DistributionAnswer): InspectedDistribution {
  const warnings: string[] = [];
  if (!answer) return { status: 'Missing answer', quality: 'unusable', warnings: ['Missing answer'] };
  const score = question.type === 'score' ? bounded(answer.score, question.criteria.length - 1) : undefined;
  const confidence = question.type !== 'noul' ? bounded(answer.confidence, 1) : undefined;
  const noul = question.type === 'noul' ? bounded(answer.noul, 1) : undefined;
  const choice =
    question.type === 'choice' && typeof answer.choice === 'string' && Object.hasOwn(question.criteria, answer.choice)
      ? answer.choice
      : undefined;
  if (answer.type !== question.type) warnings.push('Answer type does not match question');
  if (question.type === 'score' && score === undefined) warnings.push('Invalid score');
  if (question.type !== 'noul' && confidence === undefined) warnings.push('Invalid confidence');
  if (question.type === 'noul' && noul === undefined) warnings.push('Invalid probability');
  if (question.type === 'choice' && choice === undefined) warnings.push('Choice is not an offered criterion');
  const result: InspectedDistribution = {
    status: 'Answered',
    quality: warnings.length ? 'unusable' : 'valid',
    score,
    confidence,
    noul,
    choice,
    warnings,
  };
  const keys =
    question.type === 'score'
      ? question.criteria.map((_, index) => String(index))
      : question.type === 'choice'
        ? Object.keys(question.criteria)
        : [];
  if (question.type !== 'noul') {
    const raw = answer.probabilities;
    if (raw === undefined) {
      warnings.push('Distribution unavailable; ordinary ranking only');
      if (result.quality !== 'unusable') result.quality = 'degraded';
    } else if (
      !keys.length ||
      !raw ||
      typeof raw !== 'object' ||
      Array.isArray(raw) ||
      keys.some(key => !Object.hasOwn(raw, key) || bounded(raw[key], 1) === undefined) ||
      Object.keys(raw).some(key => !keys.includes(key))
    ) {
      warnings.push('Invalid distribution');
      result.quality = 'unusable';
    } else {
      const sum = keys.reduce((total, key) => total + raw[key], 0);
      if (Math.abs(sum - 1) > ANSWER_TOLERANCE.distributionSum + ANSWER_TOLERANCE.equality) {
        warnings.push('Distribution does not sum to 1');
        result.quality = 'unusable';
      } else if (
        question.type === 'score' &&
        score !== undefined &&
        Math.abs(keys.reduce((total, key, index) => total + index * raw[key], 0) / sum - score) >
          ANSWER_TOLERANCE.expectedScore + ANSWER_TOLERANCE.equality
      ) {
        warnings.push('Score does not match distribution expected value');
        result.quality = 'unusable';
      } else if (
        question.type === 'choice' &&
        choice !== undefined &&
        raw[choice] + ANSWER_TOLERANCE.equality < Math.max(...keys.map(key => raw[key]))
      ) {
        warnings.push('Choice is not a most probable criterion');
        result.quality = 'unusable';
      } else if (result.quality === 'valid') {
        result.probabilities = Object.fromEntries(keys.map(key => [key, raw[key]]));
      }
    }
  }
  if (result.quality === 'unusable') result.status = 'Invalid answer';
  return result;
}

export function inspectScoreDistribution(answer?: DistributionAnswer, maximum = 3): InspectedDistribution {
  return inspectDistribution(
    { type: 'score', instructions: '', criteria: Array.from({ length: maximum + 1 }, (_, index) => String(index)) },
    answer,
  );
}

export const DEFAULT_EMPHASIS_POLICY = { score: 2.4, confidence: 0.7, gap: 0.3, usefulProbability: 0.8 };
export const DEFAULT_NEXT_BEST_POLICY = {
  confidence: 0.6,
  probability: 0.5,
  gap: 0.15,
  scoreConfidence: 0.55,
  usefulProbability: 0.7,
};

export type EmphasisPolicy = typeof DEFAULT_EMPHASIS_POLICY;
export type NextBestPolicy = typeof DEFAULT_NEXT_BEST_POLICY;

export type EmphasisEvidence = {
  score?: number;
  confidence?: number;
  usefulProbability?: number;
  quality?: DistributionQuality;
  primaryEligible?: boolean;
  primaryBlockedReason?: string;
};

export type EmphasisDecision = EmphasisEvidence & {
  variant: 'primary' | 'secondary' | 'ghost';
  size: 'small' | 'medium' | 'large';
  tier: 'lead' | 'peer' | 'alternative';
  reason: string;
  gap?: number;
};

/** Compare only the visible choices without changing their order or inventing evidence. */
export function evaluateEmphasis(
  ids: readonly string[],
  evidence: Record<string, EmphasisEvidence> = {},
  policy: EmphasisPolicy = DEFAULT_EMPHASIS_POLICY,
): Record<string, EmphasisDecision> {
  const choices = [...new Set(ids)];
  const scores = choices.map(id => ({ id, ...evidence[id] }));
  const complete = scores.every(a => a.quality !== 'unusable' && validNumber(a.score, 3) && validNumber(a.confidence, 1));
  const best = scores.reduce<(typeof scores)[number] | undefined>(
    (leader, a) => (a.quality !== 'unusable' && validNumber(a.score, 3) && (!leader || a.score > leader.score!) ? a : leader),
    undefined,
  );
  const runner = Math.max(0, ...scores.filter(a => a.id !== best?.id).map(a => (validNumber(a.score, 3) ? a.score : 3)));
  const gap = best ? best.score! - runner : 0;
  const p = policy;
  const failure =
    !best || !complete
      ? 'Missing or invalid score/confidence'
      : best.primaryEligible === false
        ? best.primaryBlockedReason ?? 'Primary emphasis lacks required evidence'
        : !meets(best.score!, p.score)
          ? `Leading score below ${p.score}/3`
          : !meets(best.confidence!, p.confidence)
            ? `Leading confidence below ${p.confidence * 100}%`
            : best.quality === 'degraded' || !validNumber(best.usefulProbability, 1)
              ? 'Leading distribution unavailable or invalid'
              : !meets(best.usefulProbability, p.usefulProbability)
                ? `Useful probability below ${p.usefulProbability * 100}%`
                : !meets(gap, p.gap)
                  ? `Lead below ${p.gap} points`
                  : '';
  return Object.fromEntries(
    scores.map(a => {
      const lead = !failure && a.id === best?.id;
      const alternative = !failure && !lead && (a.score! < 2 || a.confidence! < 0.55);
      return [
        a.id,
        {
          score: a.score,
          confidence: a.confidence,
          usefulProbability: a.usefulProbability,
          quality: a.quality,
          primaryEligible: a.primaryEligible,
          primaryBlockedReason: a.primaryBlockedReason,
          gap: a.id === best?.id ? gap : undefined,
          variant: lead ? 'primary' : alternative ? 'ghost' : 'secondary',
          size: lead && choices.length === 1 ? 'large' : alternative ? 'small' : 'medium',
          tier: lead ? 'lead' : alternative ? 'alternative' : 'peer',
          reason: lead
            ? `Clear leader: score ${a.score!.toFixed(2)}/3, confidence ${Math.round(a.confidence! * 100)}%, lead ${gap.toFixed(2)}`
            : failure
              ? `Equal emphasis: ${failure}`
              : alternative
                ? 'Optional alternative'
                : 'Another visible action has stronger evidence',
        } satisfies EmphasisDecision,
      ];
    }),
  );
}

export type NextBestCandidateAnswer = {
  status: string;
  choice?: string;
  confidence?: number;
  probabilities?: Record<string, number>;
  quality?: DistributionQuality;
  warnings?: string[];
  reason?: string;
};

export type NextBestEvaluation = {
  enabled: boolean;
  accepted: boolean;
  reason: string;
  choice?: string;
  confidence?: number;
  probability?: number;
  runnerUp?: string;
  gap?: number;
  usefulProbability?: number;
  usefulnessConfidence?: number;
};

/** Validate a nominated next-best choice against distribution, eligibility, policy, and usefulness floors. */
export function evaluateNextBest(
  answer: NextBestCandidateAnswer | undefined,
  eligibleIds: readonly string[],
  evidence: Record<string, EmphasisEvidence>,
  enabled: boolean,
  restricted: readonly string[] = [],
  policy: NextBestPolicy = DEFAULT_NEXT_BEST_POLICY,
): NextBestEvaluation {
  const result: NextBestEvaluation = {
    enabled,
    accepted: false,
    reason: 'No choice received',
    choice: answer?.choice,
    confidence: answer?.confidence,
  };
  if (!answer) return result;
  if (answer.status === 'Invalidated') return { ...result, reason: answer.reason ?? 'Choice invalidated by final evidence' };
  const checked = inspectDistribution(
    {
      type: 'choice',
      instructions: '',
      criteria: Object.fromEntries(Object.keys(answer.probabilities ?? {}).map(id => [id, id])),
    },
    { type: 'choice', choice: answer.choice, confidence: answer.confidence, probabilities: answer.probabilities },
  );
  const distribution = checked.probabilities;
  const choice = checked.choice;
  if (
    answer.status !== 'Answered' ||
    (answer.quality !== undefined && answer.quality !== 'valid') ||
    checked.quality !== 'valid' ||
    !choice ||
    !distribution
  ) {
    return {
      ...result,
      reason: `Invalid choice or distribution${checked.warnings.length ? `: ${checked.warnings.join('; ')}` : ''}`,
    };
  }
  const runner = Object.entries(distribution)
    .filter(([id]) => id !== choice)
    .sort((a, b) => b[1] - a[1])[0];
  Object.assign(result, {
    probability: distribution[choice],
    runnerUp: runner?.[0],
    gap: distribution[choice] - (runner?.[1] ?? 0),
  });
  if (!enabled) return { ...result, reason: 'Choice influence disabled' };
  if (choice === 'none') return { ...result, reason: 'Jev found no useful toolbar action' };
  if (!eligibleIds.includes(choice)) return { ...result, reason: 'Nominee is not eligible for the scored toolbar' };
  if (restricted.includes(choice)) return { ...result, reason: 'Page policy prevents primary emphasis' };
  const p = policy;
  const s = evidence[choice];
  Object.assign(result, { usefulProbability: s?.usefulProbability, usefulnessConfidence: s?.confidence });
  if (s?.primaryEligible === false) return { ...result, reason: s.primaryBlockedReason ?? 'Primary emphasis lacks required evidence' };
  if (checked.confidence! < p.confidence) return { ...result, reason: `Choice confidence below ${Math.round(p.confidence * 100)}%` };
  if (result.probability! < p.probability) return { ...result, reason: `Choice probability below ${Math.round(p.probability * 100)}%` };
  if (!meets(result.gap!, p.gap)) return { ...result, reason: `Choice lead below ${Math.round(p.gap * 100)} percentage points` };
  if (
    !s ||
    (s.quality !== undefined && s.quality !== 'valid') ||
    !validNumber(s.score, 3) ||
    !validNumber(s.confidence, 1) ||
    !validNumber(s.usefulProbability, 1)
  ) {
    return { ...result, reason: 'Missing or invalid usefulness evidence' };
  }
  if (s.confidence < p.scoreConfidence) return { ...result, reason: `Usefulness confidence below ${Math.round(p.scoreConfidence * 100)}%` };
  if (s.usefulProbability < p.usefulProbability) {
    return { ...result, reason: `Helpful-or-better probability below ${Math.round(p.usefulProbability * 100)}%` };
  }
  return { ...result, accepted: true, reason: 'Choice supported by usefulness and a clear probability lead' };
}

export type SurfacePresentationOptions = {
  suppressPrimary?: boolean;
  restrictedIds?: readonly string[];
  nextBestId?: string;
  overrideDefaultId?: string;
  fallbackDefaultId?: string;
  policy?: EmphasisPolicy;
  formatReason?: (context: {
    id: string;
    row: EmphasisDecision;
    lead: boolean;
    restricted: boolean;
    overrideDefaultActive: boolean;
    fallbackDefaultActive: boolean;
    nominee?: string;
    suppressPrimary: boolean;
  }) => string;
};

/** Apply surface hierarchy and restriction precedence without inventing confidence. */
export function presentSurface(
  ids: readonly string[],
  evidence: Record<string, EmphasisEvidence> = {},
  options: SurfacePresentationOptions = {},
): Record<string, EmphasisDecision> {
  const rows = evaluateEmphasis(ids, evidence, options.policy);
  const restrictedIds = options.restrictedIds ?? [];
  const suppressPrimary = !!options.suppressPrimary;
  const nominee =
    options.nextBestId &&
    ids.includes(options.nextBestId) &&
    !restrictedIds.includes(options.nextBestId) &&
    rows[options.nextBestId]?.primaryEligible !== false
      ? options.nextBestId
      : undefined;
  const overrideDefaultActive = !!options.overrideDefaultId && !!rows[options.overrideDefaultId];
  const fallbackDefaultActive =
    !suppressPrimary &&
    !!options.fallbackDefaultId &&
    !!rows[options.fallbackDefaultId] &&
    !Object.values(rows).some(row => row.variant === 'primary');

  return Object.fromEntries(
    Object.entries(rows).map(([id, row]) => {
      const restricted = restrictedIds.includes(id) || row.primaryEligible === false;
      const lead =
        !restricted &&
        !suppressPrimary &&
        (overrideDefaultActive
          ? id === options.overrideDefaultId
          : nominee
            ? id === nominee
            : row.variant === 'primary' || (fallbackDefaultActive && id === options.fallbackDefaultId));
      const reason = options.formatReason
        ? options.formatReason({
            id,
            row,
            lead,
            restricted,
            overrideDefaultActive,
            fallbackDefaultActive,
            nominee,
            suppressPrimary,
          })
        : lead
          ? row.reason
          : restricted
            ? row.primaryBlockedReason ?? 'Policy prevents primary emphasis'
            : suppressPrimary
              ? 'Alternatives shown with equal emphasis'
              : row.variant === 'ghost'
                ? 'Secondary action'
                : row.reason;
      return [id, { ...row, variant: lead ? 'primary' : 'secondary', size: 'medium', tier: lead ? 'lead' : 'peer', reason } satisfies EmphasisDecision];
    }),
  );
}

/** A first-pass nomination cannot overrule later evidence or a final menu exclusion. Returns exact input reference when unchanged. */
export function resolveCoherence<T extends { status: string; choice?: string; reason?: string }>(
  answer: T | undefined,
  selectedIds: readonly string[],
  evidenceChanged?: string,
): T | undefined {
  if (!answer) return;
  const reason =
    evidenceChanged ??
    (answer.choice && answer.choice !== 'none' && !selectedIds.includes(answer.choice)
      ? 'Nominee is outside the final selected menu'
      : undefined);
  return reason ? { ...answer, status: 'Invalidated', reason } : answer;
}

export type SlotPolicy = {
  maxTotal?: number;
  defaultMaxPerGroup?: number;
  maxPerGroup?: Record<string, number>;
  limitReasons?: {
    maxTotal?: string;
    perGroup?: Record<string, string>;
    defaultGroup?: string;
  };
};

/** Greedily fit ranked candidates under total and per-group quotas without mutating order. */
export function fitSlots<T extends { id: string; group?: string }>(
  candidates: readonly T[],
  policy: SlotPolicy = {},
): { selected: T[]; reasons: Record<string, string> } {
  const maxTotal = policy.maxTotal ?? 4;
  const defaultMaxPerGroup = policy.defaultMaxPerGroup ?? 2;
  const maxPerGroup = policy.maxPerGroup ?? {};
  const selected: T[] = [];
  const reasons: Record<string, string> = {};
  const seen = new Set<string>();
  const groupCounts = new Map<string, number>();

  for (const item of candidates) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    if (selected.length >= maxTotal) {
      reasons[item.id] = policy.limitReasons?.maxTotal ?? 'Maximum action limit';
      continue;
    }
    if (item.group !== undefined) {
      const cap = Object.hasOwn(maxPerGroup, item.group) ? maxPerGroup[item.group] : defaultMaxPerGroup;
      const count = groupCounts.get(item.group) ?? 0;
      if (count >= cap) {
        reasons[item.id] =
          policy.limitReasons?.perGroup?.[item.group] ??
          policy.limitReasons?.defaultGroup ??
          'Group action limit';
        continue;
      }
      groupCounts.set(item.group, count + 1);
    }
    selected.push(item);
  }

  return { selected, reasons };
}

/** Pin an eligible reserved item at a target index without mutating scores or requiring group metadata. */
export function reserveSlot<T extends { id: string }>(
  ordered: readonly T[],
  reserved: T | undefined,
  targetIndex: number,
  limit: number,
): T[] {
  const clampedLimit = Math.max(0, limit);
  if (!reserved || clampedLimit < 1) return ordered.slice(0, clampedLimit);
  const rest = ordered.filter(item => item.id !== reserved.id);
  const index = ordered[0]?.id === reserved.id || clampedLimit === 1 ? 0 : Math.min(Math.max(0, targetIndex), rest.length);
  rest.splice(index, 0, reserved);
  return rest.slice(0, clampedLimit);
}

/** Choose the largest measured slot count fitting available width with growth/shrink hysteresis. */
export function fitWidthSlots(
  measurements: readonly { limit: number; width: number }[],
  available: number,
  maximum: number,
  previous?: number,
  slack: { grow?: number; shrink?: number; hardMax?: number } = {},
): number {
  const hardMax = slack.hardMax ?? 7;
  const grow = slack.grow ?? 12;
  const shrink = slack.shrink ?? 2;
  const upper = Math.max(1, Math.min(hardMax, maximum));
  const candidates = measurements.filter(
    m => m.limit <= upper && Number.isFinite(m.width) && m.width <= available - (previous !== undefined && m.limit > previous ? grow : shrink),
  );
  return Math.max(1, ...candidates.map(m => m.limit));
}

export type DecisionTracePass = {
  id: string;
  status: string;
  elapsedMs: number;
  reason?: string;
};

export type DecisionTrace = {
  traceId: string;
  decisionId?: string;
  policyVersion: string;
  source: string;
  abstainReason?: string;
  degradedReason?: string;
  cacheLayer?: 'server' | 'browser';
  cacheStatus?: 'hit' | 'miss' | 'shared' | 'bypass';
  passTimings: DecisionTracePass[];
  errorCategories: string[];
  selectedIds: string[];
  constraintsComplete?: boolean;
  budgetExceeded?: boolean;
};

/** Construct an allowlist-only PII-free trace for structured server telemetry. */
export function buildDecisionTrace(input: DecisionTrace): DecisionTrace {
  return {
    traceId: String(input.traceId),
    ...(input.decisionId !== undefined ? { decisionId: String(input.decisionId) } : {}),
    policyVersion: String(input.policyVersion),
    source: String(input.source),
    ...(input.abstainReason !== undefined ? { abstainReason: String(input.abstainReason) } : {}),
    ...(input.degradedReason !== undefined ? { degradedReason: String(input.degradedReason) } : {}),
    ...(input.cacheLayer !== undefined ? { cacheLayer: input.cacheLayer } : {}),
    ...(input.cacheStatus !== undefined ? { cacheStatus: input.cacheStatus } : {}),
    passTimings: input.passTimings.map(pass => ({
      id: String(pass.id),
      status: String(pass.status),
      elapsedMs: Number.isFinite(pass.elapsedMs) ? Math.max(0, pass.elapsedMs) : 0,
      ...(pass.reason !== undefined ? { reason: String(pass.reason) } : {}),
    })),
    errorCategories: [...new Set(input.errorCategories.map(String))],
    selectedIds: input.selectedIds.map(String),
    ...(input.constraintsComplete !== undefined ? { constraintsComplete: Boolean(input.constraintsComplete) } : {}),
    ...(input.budgetExceeded !== undefined ? { budgetExceeded: Boolean(input.budgetExceeded) } : {}),
  };
}
