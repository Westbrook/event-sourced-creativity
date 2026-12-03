import {
  computeEvidenceCoverage,
  evidenceRows,
  evidenceSection,
  type EvidenceCoverage,
  type EvidenceRow,
  type EvidenceSection,
  type EvidenceSource,
} from './engine/context.ts';

/** Coverage contains counts only. It never duplicates authored evidence. */
export type { EvidenceRow, EvidenceSource, EvidenceSection };
export type DecisionEvidenceCoverage = EvidenceCoverage;
export { evidenceRows, evidenceSection };

const STILL_COVERAGE_MEANING =
  'Counts describe authorized evidence before and after this request budget. Field lengths exclude redacted URLs. Upstream-bounded text may have been shortened before preparation. Omitted or unavailable is unknown, never zero activity or permission to disregard a constraint.';

export function decisionEvidenceCoverage(
  sources: Record<string, EvidenceSource>,
  included: Record<string, EvidenceRow[]>,
): DecisionEvidenceCoverage {
  return computeEvidenceCoverage(sources, included, {
    meaning: STILL_COVERAGE_MEANING,
    requiredConstraintSections: ['focus.lockedConstraints'],
  });
}
