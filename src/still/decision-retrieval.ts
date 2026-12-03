import {
  selectByDiversity,
  type DiversityCandidate,
  type DiversityContext,
} from './engine/context.ts';

/** Local retrieval scores order evidence; they are not probabilities or quality judgments. */
export type DecisionRetrievalCandidate<T> = DiversityCandidate<T>;
export type DecisionRetrievalContext = DiversityContext;

export function selectDecisionEvidence<T>(
  candidates: readonly DecisionRetrievalCandidate<T>[],
  context: DecisionRetrievalContext,
  requestedLimit: number,
) {
  return selectByDiversity(candidates, context, requestedLimit);
}
