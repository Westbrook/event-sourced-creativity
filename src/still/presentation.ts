import type { Answer } from './decision-types.ts';
import { inspectScoreAnswer } from './decision-answer.ts';
import {
  DEFAULT_EMPHASIS_POLICY,
  evaluateEmphasis,
  presentSurface,
  type EmphasisDecision,
  type EmphasisEvidence,
} from './engine/core.ts';

export const PRIMARY_POLICY = DEFAULT_EMPHASIS_POLICY;
export type { EmphasisEvidence };
export type Emphasis = EmphasisDecision;

/** Compare only the choices on screen, without changing their order or inventing evidence. */
export function presentEvidence(
  ids: string[],
  evidence: Record<string, EmphasisEvidence> = {},
  policy = PRIMARY_POLICY,
): Record<string, Emphasis> {
  return evaluateEmphasis(ids, evidence, policy);
}

export function presentActions(ids: string[], answers: Record<string, Answer> = {}, prefix = 'use_'): Record<string, Emphasis> {
  const evidence = Object.fromEntries(
    ids.map(id => {
      const inspected = inspectScoreAnswer(answers[prefix + id]);
      const usable = inspected.quality !== 'unusable';
      const distribution = inspected.probabilities;
      return [
        id,
        {
          score: usable ? inspected.score : undefined,
          confidence: usable ? inspected.confidence : undefined,
          quality: inspected.quality,
          usefulProbability: distribution ? Math.min(1, distribution['2'] + distribution['3']) : undefined,
        },
      ];
    }),
  );
  return presentEvidence(ids, evidence);
}

/** Page hierarchy is separate from model evidence; defaults never invent confidence. */
export function presentToolbar(
  ids: string[],
  evidence: Record<string, EmphasisEvidence> = {},
  options: { view?: string; emptyProject?: boolean; more?: boolean; secondaryOnly?: string[]; nextBest?: string } = {},
): Record<string, Emphasis> {
  return presentSurface(ids, evidence, {
    suppressPrimary: !!options.more,
    restrictedIds: options.secondaryOnly,
    nextBestId: options.nextBest,
    overrideDefaultId: options.view === 'documents' && options.emptyProject ? 'new-document' : undefined,
    fallbackDefaultId: options.view === 'projects' ? 'new-project' : undefined,
    policy: PRIMARY_POLICY,
    formatReason: ({ id, row, restricted, overrideDefaultActive, fallbackDefaultActive, nominee, suppressPrimary }) =>
      overrideDefaultActive && !suppressPrimary && !restricted
        ? id === 'new-document'
          ? 'Page default: Start this empty project with a document'
          : 'Alternative to starting this empty project'
        : nominee === id && !suppressPrimary
          ? 'Jev next best action: choice supported by usefulness'
          : row.primaryEligible === false
            ? row.primaryBlockedReason ?? 'Primary emphasis lacks required evidence'
            : restricted
              ? id === 'refresh-generation'
                ? 'Policy: refresh reads saved status; it does not reconcile provider acceptance'
                : 'Policy: another paid request is never emphasized while original acceptance is unknown'
              : suppressPrimary
                ? 'More shows alternatives with equal emphasis'
                : nominee
                  ? 'Alternative to Jev next best action'
                  : fallbackDefaultActive && id === 'new-project'
                    ? 'Page default: New project opens a reversible form'
                    : row.variant === 'ghost'
                      ? 'Secondary action; escape controls use ghost'
                      : row.reason,
  });
}
