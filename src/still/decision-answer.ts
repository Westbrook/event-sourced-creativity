import {
  ANSWER_TOLERANCE,
  inspectDistribution,
  inspectScoreDistribution,
  type DistributionQuality,
  type InspectedDistribution,
} from './engine/core.ts';
import type { Answer, Question } from './decision-types.ts';

export type DecisionAnswerQuality = DistributionQuality;
export type InspectedDecisionAnswer = InspectedDistribution;
export { ANSWER_TOLERANCE };

/** Shared policy for ranking, inspection, finder resolution and primary emphasis. */
export function inspectDecisionAnswer(question: Question, answer?: Answer): InspectedDecisionAnswer {
  return inspectDistribution(question, answer);
}

/** Most Still usefulness and fit questions share the four-point rubric. */
export function inspectScoreAnswer(answer?: Answer, maximum = 3): InspectedDecisionAnswer {
  return inspectScoreDistribution(answer, maximum);
}
