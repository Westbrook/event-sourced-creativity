/** Pure context-budgeting, field-aware evidence coverage, and O(K*N) diversity retrieval. */

export type EvidenceRow = { id: string; fields?: Record<string, string> };
export type EvidenceSource = { total: number; rows: EvidenceRow[]; upstreamBounded?: boolean };
export type EvidenceSection = {
  available: number;
  included: number;
  omitted: number;
  status: 'complete' | 'partial' | 'unavailable' | 'upstream-bounded';
  upstreamBounded?: boolean;
  fields: Record<string, { availableCharacters: number; includedCharacters: number; truncatedItems: number; omittedItems: number }>;
};

export type EvidenceCoverage = {
  version: 1;
  meaning: string;
  sections: Record<string, EvidenceSection>;
  constraintsComplete: boolean;
  budgetExceeded: boolean;
};

export function evidenceRows<T>(
  values: readonly T[],
  id: (value: T) => string,
  fields: (value: T) => Record<string, string> = () => ({}),
): EvidenceRow[] {
  return values.map(value => ({ id: id(value), fields: fields(value) }));
}

export function evidenceSection(source: EvidenceSource, included: EvidenceRow[]): EvidenceSection {
  const original = new Map(source.rows.map(row => [row.id, row]));
  const current = new Map(included.map(row => [row.id, row]));
  const fields: EvidenceSection['fields'] = {};
  for (const row of original.values()) {
    for (const [field, text] of Object.entries(row.fields ?? {})) {
      const count = (fields[field] ??= { availableCharacters: 0, includedCharacters: 0, truncatedItems: 0, omittedItems: 0 });
      const present = current.get(row.id)?.fields?.[field];
      count.availableCharacters += text.length;
      count.includedCharacters += present?.length ?? 0;
      if (present === undefined) count.omittedItems++;
      else if (present.length < text.length) count.truncatedItems++;
    }
  }
  const omitted = Math.max(0, source.total - current.size);
  const partial = omitted > 0 || Object.values(fields).some(f => f.truncatedItems > 0 || f.omittedItems > 0);
  return {
    available: source.total,
    included: current.size,
    omitted,
    status:
      source.total > 0 && !current.size
        ? 'unavailable'
        : partial
          ? 'partial'
          : source.upstreamBounded
            ? 'upstream-bounded'
            : 'complete',
    ...(source.upstreamBounded ? { upstreamBounded: true } : {}),
    fields,
  };
}

export function computeEvidenceCoverage(
  sources: Record<string, EvidenceSource>,
  included: Record<string, EvidenceRow[]>,
  options: { meaning: string; requiredConstraintSections: readonly string[] },
): EvidenceCoverage {
  const sections = Object.fromEntries(
    Object.entries(sources).map(([name, source]) => [name, evidenceSection(source, included[name] ?? [])]),
  );
  return {
    version: 1,
    meaning: options.meaning,
    sections,
    constraintsComplete: options.requiredConstraintSections.every(key => sections[key]?.status === 'complete'),
    budgetExceeded: false,
  };
}

export type BudgetTrimStep =
  | { kind: 'shift' | 'pop'; items: unknown[]; minLength: number }
  | { kind: 'splice-where'; items: unknown[]; predicate: (item: unknown) => boolean }
  | { kind: 'shorten'; apply: () => number };

const utf8Encoder = new TextEncoder();
export const utf8JsonBytes = (value: unknown): number => utf8Encoder.encode(JSON.stringify(value)).byteLength;

/** Trim a mutable payload to maxBytes in O(N) incremental byte steps, finalizing coverage and exact UTF-8 check once. */
export function trimToBudget<T>(options: {
  value: T;
  maxBytes: number;
  steps: readonly BudgetTrimStep[];
  finalizeCoverage: () => void;
  measureItemBytes?: (item: unknown) => number;
}): { bytes: number; budgetExceeded: boolean } {
  const measure = options.measureItemBytes ?? utf8JsonBytes;
  const runPass = (currentBytes: number): number => {
    let bytes = currentBytes;
    for (const step of options.steps) {
      if (bytes <= options.maxBytes) break;
      if (step.kind === 'shift' || step.kind === 'pop') {
        while (bytes > options.maxBytes && step.items.length > step.minLength) {
          const removed = step.kind === 'shift' ? step.items.shift() : step.items.pop();
          bytes -= measure(removed) + (step.items.length > 0 ? 1 : 0);
        }
      } else if (step.kind === 'splice-where') {
        while (bytes > options.maxBytes) {
          const index = step.items.findIndex(step.predicate);
          if (index < 0) break;
          const [removed] = step.items.splice(index, 1);
          bytes -= measure(removed) + (step.items.length > 0 ? 1 : 0);
        }
      } else if (step.kind === 'shorten') {
        bytes -= step.apply();
      }
    }
    return bytes;
  };

  options.finalizeCoverage();
  let exact = utf8JsonBytes(options.value);
  if (exact <= options.maxBytes) return { bytes: exact, budgetExceeded: false };

  runPass(exact);
  options.finalizeCoverage();
  exact = utf8JsonBytes(options.value);
  if (exact > options.maxBytes) {
    runPass(exact);
    options.finalizeCoverage();
    exact = utf8JsonBytes(options.value);
  }
  return { bytes: exact, budgetExceeded: exact > options.maxBytes };
}

export type DiversityCandidate<T> = {
  id: string;
  value: T;
  projectId: string;
  documentId?: string;
  category?: string;
  title: string;
  text?: string;
  related?: boolean;
  focused?: boolean;
  changedRecently?: boolean;
};

export type DiversityContext = {
  goal?: string;
  focusText?: string;
  projectId?: string;
  documentId?: string;
};

const DEFAULT_IGNORED_WORDS = new Set([
  'the', 'and', 'for', 'from', 'with', 'this', 'that', 'into', 'have', 'has', 'are', 'was',
  'were', 'will', 'would', 'could', 'should', 'can', 'not', 'but', 'you', 'your', 'our', 'their', 'they',
]);

const tokenize = (value: string | undefined, ignoredWords: ReadonlySet<string>) =>
  new Set(
    (value ?? '')
      .slice(0, 4000)
      .replace(/https?:\/\/\S+/g, '')
      .toLowerCase()
      .normalize('NFKC')
      .match(/[\p{L}\p{N}]{3,}/gu)
      ?.filter(word => !ignoredWords.has(word)) ?? [],
  );

const tokenOverlap = (query: Set<string>, candidate: Set<string>) => {
  let count = 0;
  for (const word of query) {
    if (candidate.has(word)) {
      count++;
      if (count >= 8) return 8;
    }
  }
  return count;
};

const compareIds = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** O(K * N) greedy diversity retrieval preserving exact relevance and tie-break order. */
export function selectByDiversity<T>(
  candidates: readonly DiversityCandidate<T>[],
  context: DiversityContext,
  requestedLimit: number,
  options: { ignoredWords?: ReadonlySet<string>; strategy?: string } = {},
) {
  const limit = Number.isFinite(requestedLimit) ? Math.max(0, Math.floor(requestedLimit)) : 0;
  const ignoredWords = options.ignoredWords ?? DEFAULT_IGNORED_WORDS;
  const strategy = options.strategy ?? 'goal-focus-relationships-diversity-v1';
  const goal = tokenize(context.goal, ignoredWords);
  const focus = tokenize(context.focusText, ignoredWords);

  const remaining = candidates.map(candidate => {
    const fields = tokenize(`${candidate.title} ${candidate.text ?? ''}`, ignoredWords);
    const goalMatches = tokenOverlap(goal, fields);
    const focusMatches = tokenOverlap(focus, fields);
    const reasons: string[] = [];
    let score = 0;
    if (candidate.focused) reasons.push('current_focus');
    if (goalMatches) {
      score += goalMatches * 4;
      reasons.push('goal_overlap');
    }
    if (focusMatches) {
      score += focusMatches * 2;
      reasons.push('focus_overlap');
    }
    if (candidate.related) {
      score += 6;
      reasons.push('explicit_relationship');
    }
    if (candidate.changedRecently) {
      score += 0.5;
      reasons.push('recent_change');
    }
    if (context.documentId && candidate.documentId === context.documentId) {
      score += 0.5;
      reasons.push('current_document');
    }
    if (context.projectId && candidate.projectId === context.projectId) {
      score += 0.25;
      reasons.push('current_project');
    }
    return { candidate, score, reasons };
  });

  const selected: { id: string; value: T; score: number; reasons: string[] }[] = [];
  const documents = new Map<string, number>();
  const projects = new Map<string, number>();
  const categories = new Map<string, number>();
  const documentKey = (candidate: DiversityCandidate<T>) =>
    candidate.documentId ? `${candidate.projectId}\0${candidate.documentId}` : '';
  const penalty = (candidate: DiversityCandidate<T>) =>
    (documents.get(documentKey(candidate)) ?? 0) * 3 +
    (projects.get(candidate.projectId) ?? 0) +
    (candidate.category ? categories.get(candidate.category) ?? 0 : 0) * 0.5;

  const beats = (a: (typeof remaining)[number], b: (typeof remaining)[number]) => {
    const focusedDiff = Number(!!a.candidate.focused) - Number(!!b.candidate.focused);
    if (focusedDiff !== 0) return focusedDiff > 0;
    const adjustedDiff = (a.score - penalty(a.candidate)) - (b.score - penalty(b.candidate));
    if (adjustedDiff !== 0) return adjustedDiff > 0;
    const scoreDiff = a.score - b.score;
    if (scoreDiff !== 0) return scoreDiff > 0;
    return compareIds(a.candidate.id, b.candidate.id) < 0;
  };

  while (selected.length < limit && remaining.length) {
    let bestIndex = 0;
    for (let i = 1; i < remaining.length; i++) {
      if (beats(remaining[i], remaining[bestIndex])) bestIndex = i;
    }
    const [next] = remaining.splice(bestIndex, 1);
    const candidate = next.candidate;
    const reasons = [...next.reasons];
    if (selected.length && !projects.has(candidate.projectId)) reasons.push('project_diversity');
    if (selected.length && candidate.documentId && !documents.has(documentKey(candidate))) reasons.push('document_diversity');
    if (selected.length && candidate.category && !categories.has(candidate.category)) reasons.push('category_diversity');
    if (!reasons.length) reasons.push('deterministic_coverage');
    selected.push({ id: candidate.id, value: candidate.value, score: next.score, reasons });
    projects.set(candidate.projectId, (projects.get(candidate.projectId) ?? 0) + 1);
    if (candidate.documentId) documents.set(documentKey(candidate), (documents.get(documentKey(candidate)) ?? 0) + 1);
    if (candidate.category) categories.set(candidate.category, (categories.get(candidate.category) ?? 0) + 1);
  }

  return {
    selected,
    coverage: {
      candidateTotal: candidates.length,
      included: selected.length,
      omitted: candidates.length - selected.length,
      limit,
      strategy,
      omissionReason: candidates.length > selected.length ? 'bounded_retrieval' : null,
    },
  };
}
