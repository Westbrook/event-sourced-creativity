import type { GenerationDecisionContext } from './generation-decision.ts';
import type { PaletteFeedback } from './palette-feedback.ts';
import type { ExplicitGoal, SurfaceContext } from './workflow-state.ts';

/** Leaf Still decision types shared downward across policy, assessment, and diagnostics modules. */
export type Position = {
  projectId: string;
  documentId: string;
  blockId: string;
  outputId: string;
  view: string;
  intent: string;
  recentActions: string[];
  itemIndex?: number;
  actionLimit?: number;
  palette?: PaletteFeedback;
  generation?: GenerationDecisionContext;
  surfaceContext?: SurfaceContext;
  goal?: ExplicitGoal;
};

export type Abilities = {
  author: boolean;
  generate: boolean;
  projectCreate: boolean;
  formats: string[];
};

export type Action = {
  id: string;
  label: string;
  group: 'navigate' | 'write' | 'context' | 'make' | 'reflect';
  description: string;
};

export type Question =
  | { type: 'noul'; instructions: string }
  | { type: 'score'; instructions: string; criteria: string[] }
  | { type: 'choice'; instructions: string; criteria: Record<string, string> };

export type Answer = {
  type?: string;
  score?: number;
  confidence?: number;
  noul?: number;
  choice?: string;
  probabilities?: Record<string, number>;
};

export type RankingRow = {
  id: string;
  questionId: string;
  reason: string;
  localReason?: string;
  base?: number;
  basis?: 'jev' | 'policy';
  adjustments?: { label: string; delta: number; questions: string[] }[];
  value?: number;
  rank?: number;
  selected?: number;
};
