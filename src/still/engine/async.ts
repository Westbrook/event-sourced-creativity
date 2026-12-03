/** Pure execution budget, provider accounting, and abort-isolated single-flight LRU cache. */

export type AdapterErrorCategory =
  | 'timeout'
  | 'aborted'
  | 'rate-limited'
  | 'invalid-schema'
  | 'storage-error'
  | 'transport-error';

/** One request budget shared by preparation, assessment, enrichment, and repair. */
export class ExecutionBudget {
  readonly deadline: number;
  private readonly controller = new AbortController();
  private readonly parents: AbortSignal[];
  private readonly now: () => number;

  constructor(startedAt: number, timeoutMs = 10_000, signal?: AbortSignal, now?: () => number) {
    this.now = now ?? (() => startedAt);
    this.deadline = startedAt + timeoutMs;
    this.parents = [this.controller.signal, ...(signal ? [signal] : [])];
  }

  remaining(): number {
    return Math.max(0, this.deadline - this.now());
  }

  reason(): 'cancelled' | 'latency_budget' | undefined {
    return this.parents.some(signal => signal.aborted)
      ? 'cancelled'
      : this.remaining() <= 0
        ? 'latency_budget'
        : undefined;
  }

  signal(maximumMs: number): AbortSignal {
    return AbortSignal.any([...this.parents, AbortSignal.timeout(Math.max(1, Math.min(maximumMs, this.remaining())))]);
  }

  cancel(): void {
    this.controller.abort();
  }
}

/** Retain numeric provider accounting only, never arbitrary provider metadata. */
export function sanitizeUsage(value: unknown): Record<string, number> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const entries = Object.entries(value)
    .filter(
      ([key, number]) =>
        /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(key) &&
        typeof number === 'number' &&
        Number.isFinite(number) &&
        number >= 0 &&
        number <= 1e12,
    )
    .slice(0, 32);
  return entries.length ? (Object.fromEntries(entries) as Record<string, number>) : undefined;
}

export type ProviderPassSummary = {
  id: string;
  status: string;
  model?: string;
  usage?: Record<string, number>;
  elapsedMs: number;
};

export function summarizeProviderPasses(requestedModel: string, passes: readonly ProviderPassSummary[]) {
  const usage: Record<string, number> = {};
  for (const pass of passes) {
    for (const [key, value] of Object.entries(pass.usage ?? {})) {
      usage[key] = (Object.hasOwn(usage, key) ? usage[key] : 0) + value;
    }
  }
  return {
    requestedModel,
    resolvedModels: [...new Set(passes.flatMap(pass => (pass.model ? [pass.model] : [])))],
    usage,
    passes: passes.map(({ id, status, model, usage: passUsage, elapsedMs }) => ({
      id,
      status,
      model,
      usage: passUsage,
      elapsedMs,
    })),
  };
}

export const stableKey = (value: unknown): string =>
  JSON.stringify(value, (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]]))
      : v,
  );

export const DEFAULT_CACHE_TTL_MS = 5 * 60_000;

export type CacheStatus = 'hit' | 'miss' | 'shared' | 'bypass';

export type CacheEvent = {
  type: 'hit' | 'miss' | 'shared' | 'bypass' | 'evict' | 'skip-oversize' | 'pending-saturated';
  keyBytes?: number;
  valueBytes?: number;
};

type CacheEntry<T> = {
  value: T;
  at: number;
  expires: number;
  latency: number;
  bytes: number;
  stored: boolean;
};

type PendingLoad<T> = {
  promise: Promise<CacheEntry<T>>;
  controller: AbortController;
  waiters: number;
  seq: number;
};

export type MemoryCacheOptions<T> = {
  accept: (value: T) => boolean;
  ttl?: (value: T) => number;
  latency?: (value: T) => number | undefined;
  age?: (value: T) => number;
  now: () => number;
  defaultTtlMs?: number;
  maxEntries?: number;
  maxBytes?: number;
  maxPending?: number;
  onEvent?: (event: CacheEvent) => void;
};

export type CacheRunOptions = boolean | { bypass?: boolean; signal?: AbortSignal };

const createAbortError = (reason?: unknown): Error => {
  if (reason instanceof Error) return reason;
  const error = new Error(typeof reason === 'string' && reason ? reason : 'The operation was aborted');
  error.name = 'AbortError';
  return error;
};

/** Private, bounded, abort-isolated single-flight LRU cache. Never use this for authorization or mutations. */
export class MemoryCache<T> {
  private entries = new Map<string, CacheEntry<T>>();
  private pending = new Map<string, PendingLoad<T>>();
  private keySeq = new Map<string, number>();
  private bytes = 0;
  private generation = 0;
  private encoder = new TextEncoder();

  constructor(private options: MemoryCacheOptions<T>) {}

  private now(): number {
    return this.options.now();
  }

  private defaultTtlMs(): number {
    return this.options.defaultTtlMs ?? DEFAULT_CACHE_TTL_MS;
  }

  private remove(key: string): void {
    const old = this.entries.get(key);
    if (old) this.bytes -= old.bytes;
    this.entries.delete(key);
  }

  clearPending(): void {
    this.generation++;
    for (const entry of this.pending.values()) entry.controller.abort();
    this.pending.clear();
  }

  clear(): void {
    this.generation++;
    for (const entry of this.pending.values()) entry.controller.abort();
    this.entries.clear();
    this.pending.clear();
    this.keySeq.clear();
    this.bytes = 0;
  }

  private result(entry: CacheEntry<T>, status: CacheStatus) {
    const now = this.now();
    const ageMs = Math.max(0, now - entry.at);
    return {
      value: structuredClone(entry.value),
      cache: {
        status,
        ageMs,
        remainingMs: Math.max(0, entry.expires - now),
        originalLatencyMs: entry.latency,
        stored: entry.stored,
      },
    };
  }

  peek(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return;
    if (entry.expires <= this.now()) {
      this.remove(key);
      return;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return this.result(entry, 'hit');
  }

  private awaitEntry(key: string, pending: PendingLoad<T>, status: CacheStatus, signal?: AbortSignal) {
    if (!signal) {
      return pending.promise.then(
        entry => {
          pending.waiters = Math.max(0, pending.waiters - 1);
          return this.result(entry, status);
        },
        error => {
          pending.waiters = Math.max(0, pending.waiters - 1);
          throw error;
        },
      );
    }

    return new Promise<ReturnType<MemoryCache<T>['result']>>((resolve, reject) => {
      let settled = false;
      const onAbort = () => {
        if (settled) return;
        settled = true;
        pending.waiters = Math.max(0, pending.waiters - 1);
        if (pending.waiters === 0) {
          pending.controller.abort();
          if (this.pending.get(key) === pending) this.pending.delete(key);
        }
        reject(createAbortError(signal.reason));
      };
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
      pending.promise.then(
        entry => {
          if (settled) return;
          settled = true;
          signal.removeEventListener('abort', onAbort);
          pending.waiters = Math.max(0, pending.waiters - 1);
          resolve(this.result(entry, status));
        },
        error => {
          if (settled) return;
          settled = true;
          signal.removeEventListener('abort', onAbort);
          pending.waiters = Math.max(0, pending.waiters - 1);
          reject(error);
        },
      );
    });
  }

  async run(
    key: string,
    load: (signal: AbortSignal) => Promise<T>,
    options: CacheRunOptions = false,
  ) {
    const bypass = typeof options === 'boolean' ? options : !!options.bypass;
    const signal = typeof options === 'boolean' ? undefined : options.signal;
    if (signal?.aborted) throw createAbortError(signal.reason);

    if (!bypass) {
      const hit = this.peek(key);
      if (hit) {
        this.options.onEvent?.({ type: 'hit' });
        return hit;
      }
      const existing = this.pending.get(key);
      if (existing) {
        existing.waiters++;
        this.options.onEvent?.({ type: 'shared' });
        return this.awaitEntry(key, existing, 'shared', signal);
      }
    } else {
      this.remove(key);
    }

    const generation = this.generation;
    const seq = (this.keySeq.get(key) ?? 0) + 1;
    this.keySeq.set(key, seq);
    const started = this.now();
    const controller = new AbortController();
    const maxBytes = this.options.maxBytes ?? 8_000_000;
    const maxEntries = this.options.maxEntries ?? 24;
    const maxPending = this.options.maxPending ?? 64;

    const promise = Promise.resolve()
      .then(() => load(controller.signal))
      .then(value => {
        const at = this.now();
        const ttl = this.options.accept(value)
          ? Math.max(0, Math.min(this.defaultTtlMs(), this.options.ttl?.(value) ?? this.defaultTtlMs()))
          : 0;
        const valueBytes = this.encoder.encode(JSON.stringify(value)).byteLength;
        const keyBytes = this.encoder.encode(key).byteLength;
        const bytes = keyBytes + valueBytes;
        const entry: CacheEntry<T> = {
          value: structuredClone(value),
          at: at - (this.options.age?.(value) ?? 0),
          expires: at,
          stored: false,
          latency: this.options.latency?.(value) ?? Math.max(0, at - started),
          bytes,
        };
        if (ttl && generation === this.generation && seq === this.keySeq.get(key)) {
          if (bytes > maxBytes) {
            this.options.onEvent?.({ type: 'skip-oversize', keyBytes, valueBytes });
          } else {
            for (const [k, v] of this.entries) {
              if (v.expires <= at) this.remove(k);
            }
            entry.stored = true;
            entry.expires = at + ttl;
            this.remove(key);
            this.entries.set(key, entry);
            this.bytes += bytes;
            while (this.entries.size > maxEntries || this.bytes > maxBytes) {
              const oldest = this.entries.keys().next().value;
              if (oldest === undefined) break;
              this.remove(oldest);
              this.options.onEvent?.({ type: 'evict' });
            }
          }
        }
        return entry;
      });

    const pendingEntry: PendingLoad<T> = { promise, controller, waiters: 1, seq };
    // Bound pending bookkeeping; authorization/rate limiting belongs to the caller.
    if (this.pending.size < maxPending || this.pending.has(key)) {
      this.pending.set(key, pendingEntry);
    } else {
      this.options.onEvent?.({ type: 'pending-saturated' });
    }
    this.options.onEvent?.({ type: bypass ? 'bypass' : 'miss' });

    const cleanup = () => {
      if (this.pending.get(key) === pendingEntry) this.pending.delete(key);
    };
    promise.then(cleanup, cleanup);

    return this.awaitEntry(key, pendingEntry, bypass ? 'bypass' : 'miss', signal);
  }
}
