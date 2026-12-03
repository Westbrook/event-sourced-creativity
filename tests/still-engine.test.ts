import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ANSWER_TOLERANCE,
  DEFAULT_EMPHASIS_POLICY,
  DEFAULT_NEXT_BEST_POLICY,
  ExecutionBudget,
  MemoryCache,
  buildDecisionTrace,
  computeEvidenceCoverage,
  evaluateEmphasis,
  evaluateNextBest,
  evidenceRows,
  fitSlots,
  fitWidthSlots,
  inspectDistribution,
  inspectScoreDistribution,
  presentSurface,
  reserveSlot,
  resolveCoherence,
  sanitizeUsage,
  selectByDiversity,
  stableKey,
  summarizeProviderPasses,
  trimToBudget,
  utf8JsonBytes,
} from '../src/still/engine/index.ts';

const pause = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

test('src/still/engine/*.ts enforces strict zero-external-import and minimal-global boundaries', () => {
  const dir = new URL('../src/still/engine/', import.meta.url);
  const files = fs.readdirSync(dir).filter(name => name.endsWith('.ts')).sort();
  assert.deepEqual(files, ['async.ts', 'context.ts', 'core.ts', 'index.ts']);

  const forbiddenGlobals = /\b(window|document|localStorage|sessionStorage|fetch|navigator|process|Buffer|crypto|caches|indexedDB|setTimeout|setInterval|globalThis|XMLHttpRequest|WebSocket)\b|Date\.now\b/;
  for (const file of files) {
    const source = fs.readFileSync(new URL(file, dir), 'utf8');
    assert.doesNotMatch(source, forbiddenGlobals, `${file} referenced a forbidden ambient global or Date.now`);
    const imports = [...source.matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)].map(m => m[1]);
    if (file === 'core.ts') {
      assert.deepEqual(imports, [], 'core.ts must have zero imports');
    } else if (file === 'context.ts' || file === 'async.ts') {
      for (const spec of imports) assert.equal(spec, './core.ts', `${file} may only import ./core.ts`);
    } else if (file === 'index.ts') {
      for (const spec of imports) {
        assert.ok(['./core.ts', './context.ts', './async.ts'].includes(spec), `index.ts unexpected re-export ${spec}`);
      }
    }
  }
});

test('inspectDistribution validates score, choice, and noul distributions without normalizing malformed input', () => {
  const validScore = inspectScoreDistribution({
    type: 'score',
    score: 2.6,
    confidence: 0.85,
    probabilities: { '0': 0.02, '1': 0.08, '2': 0.18, '3': 0.72 },
  });
  assert.equal(validScore.quality, 'valid');
  assert.equal(validScore.status, 'Answered');
  assert.equal(validScore.probabilities?.['3'], 0.72);

  const badSum = inspectScoreDistribution({
    type: 'score',
    score: 2.5,
    confidence: 0.8,
    probabilities: { '0': 0.1, '1': 0.1, '2': 0.1, '3': 0.1 },
  });
  assert.equal(badSum.quality, 'unusable');
  assert.equal(badSum.status, 'Invalid answer');

  const validChoice = inspectDistribution(
    { type: 'choice', instructions: '', criteria: { none: 'None', a: 'A', b: 'B' } },
    { type: 'choice', choice: 'a', confidence: 0.8, probabilities: { none: 0.1, a: 0.7, b: 0.2 } },
  );
  assert.equal(validChoice.quality, 'valid');
  assert.equal(validChoice.choice, 'a');

  const validNoul = inspectDistribution({ type: 'noul', instructions: '' }, { type: 'noul', noul: 0.75 });
  assert.equal(validNoul.quality, 'valid');
  assert.equal(validNoul.noul, 0.75);
  assert.equal(ANSWER_TOLERANCE.equality, 1e-9);
});

test('evaluateEmphasis, evaluateNextBest, presentSurface, and resolveCoherence enforce abstention and precedence', () => {
  const evidence = {
    a: { score: 2.8, confidence: 0.9, usefulProbability: 0.9, quality: 'valid' as const },
    b: { score: 2.1, confidence: 0.8, usefulProbability: 0.7, quality: 'valid' as const },
  };
  const emphasis = evaluateEmphasis(['a', 'b'], evidence, DEFAULT_EMPHASIS_POLICY);
  assert.equal(emphasis.a.variant, 'primary');
  assert.equal(emphasis.b.variant, 'secondary');

  const blocked = evaluateEmphasis(
    ['a', 'b'],
    { ...evidence, a: { ...evidence.a, primaryEligible: false, primaryBlockedReason: 'Required constraint evidence is incomplete' } },
  );
  assert.equal(blocked.a.variant, 'secondary');
  assert.match(blocked.a.reason, /Required constraint evidence is incomplete/);

  const nbAnswer: {
    status: string;
    choice?: string;
    confidence?: number;
    probabilities?: Record<string, number>;
    quality?: 'valid' | 'degraded' | 'unusable';
    reason?: string;
  } = {
    status: 'Answered',
    choice: 'a',
    confidence: 0.8,
    probabilities: { none: 0.05, a: 0.75, b: 0.2 },
    quality: 'valid',
  };
  const nb = evaluateNextBest(nbAnswer, ['a', 'b'], evidence, true, [], DEFAULT_NEXT_BEST_POLICY);
  assert.equal(nb.accepted, true);
  assert.equal(evaluateNextBest(nbAnswer, ['a', 'b'], evidence, true, ['a']).accepted, false);

  // Override default beats model primary; fallback default yields to model primary; suppressPrimary disables all primaries.
  const overridden = presentSurface(['new-document', 'a'], { 'new-document': evidence.b, a: evidence.a }, { overrideDefaultId: 'new-document' });
  assert.equal(overridden['new-document'].variant, 'primary');
  assert.equal(overridden.a.variant, 'secondary');

  const yielded = presentSurface(['new-project', 'a'], { 'new-project': evidence.b, a: evidence.a }, { fallbackDefaultId: 'new-project' });
  assert.equal(yielded.a.variant, 'primary');
  assert.equal(yielded['new-project'].variant, 'secondary');

  const suppressed = presentSurface(['a', 'b'], evidence, { suppressPrimary: true });
  assert.equal(suppressed.a.variant, 'secondary');

  // resolveCoherence returns exact reference when unchanged, and invalidates when excluded or evidence changes.
  assert.equal(resolveCoherence(nbAnswer, ['a', 'b']), nbAnswer);
  const invalidated = resolveCoherence(nbAnswer, ['b']);
  assert.equal(invalidated?.status, 'Invalidated');
  assert.match(invalidated?.reason ?? '', /outside the final selected menu/);
});

test('fitSlots, reserveSlot, fitWidthSlots, and buildDecisionTrace enforce quotas, pinning, hysteresis, and allowlist', () => {
  const candidates = [
    { id: 'c1', group: 'context' },
    { id: 'c2', group: 'context' },
    { id: 'c3', group: 'context' },
    { id: 'm1', group: 'make' },
    { id: 'm2', group: 'make' },
    { id: 'w1', group: 'write' },
    { id: 'r1', group: 'reflect' },
  ];
  const fitted = fitSlots(candidates, {
    maxTotal: 4,
    defaultMaxPerGroup: 2,
    maxPerGroup: { make: 1 },
    limitReasons: {
      maxTotal: 'Four-action limit',
      perGroup: { make: 'One creation action limit' },
      defaultGroup: 'Two actions per group limit',
    },
  });
  assert.deepEqual(
    fitted.selected.map(a => a.id),
    ['c1', 'c2', 'm1', 'w1'],
  );
  assert.equal(fitted.reasons.c3, 'Two actions per group limit');
  assert.equal(fitted.reasons.m2, 'One creation action limit');
  assert.equal(fitted.reasons.r1, 'Four-action limit');

  const reserved = reserveSlot([{ id: 'edit' }, { id: 'compose' }, { id: 'create' }], { id: 'context' }, 1, 3);
  assert.deepEqual(
    reserved.map(a => a.id),
    ['edit', 'context', 'compose'],
  );

  assert.equal(
    fitWidthSlots(
      [
        { limit: 2, width: 150 },
        { limit: 3, width: 192 },
      ],
      200,
      5,
      2,
    ),
    2,
  );
  assert.equal(
    fitWidthSlots(
      [
        { limit: 2, width: 150 },
        { limit: 3, width: 192 },
      ],
      200,
      5,
      3,
    ),
    3,
  );

  const trace = buildDecisionTrace({
    traceId: 'trace-1',
    policyVersion: 'still-26',
    source: 'jev',
    cacheLayer: 'server',
    cacheStatus: 'miss',
    passTimings: [{ id: 'assessment', status: 'answered', elapsedMs: 42 }],
    errorCategories: ['rate-limited', 'rate-limited'],
    selectedIds: ['c1', 'm1'],
    constraintsComplete: true,
    budgetExceeded: false,
  });
  assert.deepEqual(trace.errorCategories, ['rate-limited']);
  assert.equal(trace.traceId, 'trace-1');
  assert.equal('decisionId' in trace, false);
});

test('computeEvidenceCoverage, trimToBudget, and selectByDiversity preserve truncation semantics and O(N) budgets', () => {
  const lockedFull = 'Must preserve the context. '.repeat(30);
  const lockedShort = lockedFull.slice(0, 400);
  const coverage = computeEvidenceCoverage(
    { 'focus.lockedConstraints': { total: 1, rows: evidenceRows([{ id: 'l1', text: lockedFull }], b => b.id, b => ({ text: b.text })) } },
    { 'focus.lockedConstraints': evidenceRows([{ id: 'l1', text: lockedShort }], b => b.id, b => ({ text: b.text })) },
    { meaning: 'test', requiredConstraintSections: ['focus.lockedConstraints'] },
  );
  assert.equal(coverage.sections['focus.lockedConstraints'].omitted, 0);
  assert.equal(coverage.sections['focus.lockedConstraints'].fields.text.truncatedItems, 1);
  assert.equal(coverage.constraintsComplete, false);

  const payload = {
    items: Array.from({ length: 40 }, (_, i) => ({ id: `i${i}`, text: '方向💡'.repeat(40) })),
    coverage: { omitted: 0 },
  };
  const trimmed = trimToBudget({
    value: payload,
    maxBytes: 2_000,
    finalizeCoverage: () => {
      payload.coverage.omitted = 40 - payload.items.length;
    },
    steps: [{ kind: 'pop', items: payload.items, minLength: 1 }],
  });
  assert.equal(trimmed.budgetExceeded, false);
  assert.ok(utf8JsonBytes(payload) <= 2_000);
  assert.equal(payload.coverage.omitted, 40 - payload.items.length);

  const retrieval = selectByDiversity(
    [
      { id: 'a', value: 'a', projectId: 'p1', documentId: 'd1', category: 'note', title: 'Lantern light', text: 'Warm lantern glow' },
      { id: 'b', value: 'b', projectId: 'p1', documentId: 'd1', category: 'note', title: 'Lantern shadow', text: 'Warm lantern shadow' },
      { id: 'c', value: 'c', projectId: 'p2', documentId: 'd2', category: 'scene', title: 'Lantern bridge', text: 'Warm lantern bridge' },
    ],
    { goal: 'Warm lantern', projectId: 'p1', documentId: 'd1' },
    2,
  );
  assert.equal(retrieval.selected.length, 2);
  assert.equal(retrieval.selected[0].id, 'a');
  assert.equal(retrieval.selected[1].id, 'c');
  assert.ok(retrieval.selected[1].reasons.includes('project_diversity'));
});

test('ExecutionBudget and MemoryCache isolate bypasses, fence superseded writes, and detach caller aborts', async () => {
  let clock = 1000;
  const budget = new ExecutionBudget(clock, 500, undefined, () => clock);
  assert.equal(budget.remaining(), 500);
  clock += 500;
  assert.equal(budget.reason(), 'latency_budget');
  assert.deepEqual(sanitizeUsage({ prompt_tokens: 10, bad: -1 }), { prompt_tokens: 10 });
  assert.equal(summarizeProviderPasses('jev-latest', [{ id: 'p1', status: 'answered', model: 'm1', usage: { tokens: 5 }, elapsedMs: 12 }]).usage.tokens, 5);
  assert.equal(stableKey({ b: 1, a: 2 }), stableKey({ a: 2, b: 1 }));

  const events: string[] = [];
  const cache = new MemoryCache<{ n: number }>({
    accept: () => true,
    now: () => clock,
    onEvent: e => events.push(e.type),
  });

  // 1. bypass: true does not coalesce onto stale pending load and fences older write-back.
  const firstGate = pause<{ n: number }>();
  const bypassGate = pause<{ n: number }>();
  const p1 = cache.run('k', () => firstGate.promise);
  const p2 = cache.run('k', () => bypassGate.promise, { bypass: true });
  bypassGate.resolve({ n: 2 });
  assert.equal((await p2).value.n, 2);
  assert.equal(cache.peek('k')?.value.n, 2);
  firstGate.resolve({ n: 1 });
  await p1;
  assert.equal(cache.peek('k')?.value.n, 2, 'superseded load must not overwrite newer bypass result');

  // 2. One coalesced waiter aborting does not cancel another waiter; all aborting cancels upstream.
  const sharedGate = pause<{ n: number }>();
  let upstreamSignal: AbortSignal | undefined;
  const ctrlA = new AbortController();
  const ctrlB = new AbortController();
  const wA = cache.run(
    'shared',
    signal => {
      upstreamSignal = signal;
      return sharedGate.promise;
    },
    { signal: ctrlA.signal },
  );
  const wB = cache.run('shared', () => sharedGate.promise, { signal: ctrlB.signal });
  ctrlA.abort();
  await assert.rejects(wA, { name: 'AbortError' });
  assert.equal(upstreamSignal?.aborted, false, 'upstream must stay alive while waiter B remains');
  sharedGate.resolve({ n: 7 });
  const resB = await wB;
  assert.equal(resB.cache.status, 'shared');
  assert.equal(resB.value.n, 7);

  // When the only waiter aborts, upstream aborts.
  const soloGate = pause<{ n: number }>();
  let soloUpstream: AbortSignal | undefined;
  const ctrlSolo = new AbortController();
  const solo = cache.run(
    'solo',
    signal => {
      soloUpstream = signal;
      return soloGate.promise;
    },
    { signal: ctrlSolo.signal },
  );
  ctrlSolo.abort();
  await assert.rejects(solo, { name: 'AbortError' });
  assert.equal(soloUpstream?.aborted, true, 'upstream must abort once waiter count drops to zero');
  assert.ok(events.includes('bypass') && events.includes('shared'));
});
