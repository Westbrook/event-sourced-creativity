import { resolveCoherence } from './engine/core.ts';
import type { NextBestAnswer } from './next-best.ts';

/** A first-pass nomination cannot overrule later evidence or a final menu exclusion. */
export function finalNextBest(
  answer: NextBestAnswer | undefined,
  selectedIds: string[],
  evidenceChanged?: string,
): NextBestAnswer | undefined {
  return resolveCoherence(answer, selectedIds, evidenceChanged);
}
