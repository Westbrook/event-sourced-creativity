import {
  DEFAULT_CACHE_TTL_MS,
  MemoryCache,
  stableKey,
  type CacheEvent,
  type CacheRunOptions,
  type CacheStatus,
} from './engine/async.ts';

/** Private, bounded memory cache. Never use this for authorization or mutations. */
export const DECISION_TTL_MS = DEFAULT_CACHE_TTL_MS;
export type DecisionCacheInfo = {
  layer: 'server' | 'browser';
  status: CacheStatus;
  ageMs: number;
  remainingMs: number;
  originalLatencyMs: number;
  stored: boolean;
};
export const stableDecisionKey = stableKey;

export class DecisionMemo<T> {
  private readonly cache: MemoryCache<T>;

  constructor(options: {
    accept: (value: T) => boolean;
    ttl?: (value: T) => number;
    latency?: (value: T) => number | undefined;
    age?: (value: T) => number;
    now?: () => number;
    maxEntries?: number;
    maxBytes?: number;
    maxPending?: number;
    onEvent?: (event: CacheEvent) => void;
  }) {
    this.cache = new MemoryCache<T>({
      ...options,
      now: options.now ?? (() => Date.now()),
      defaultTtlMs: DECISION_TTL_MS,
    });
  }

  clearPending() {
    this.cache.clearPending();
  }

  clear() {
    this.cache.clear();
  }

  peek(key: string) {
    return this.cache.peek(key);
  }

  run(key: string, load: (signal: AbortSignal) => Promise<T>, options: CacheRunOptions = false) {
    return this.cache.run(key, load, options);
  }
}
