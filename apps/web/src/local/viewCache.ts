/**
 * Lightweight in-memory Stale-While-Revalidate cache for local IndexedDB views.
 * Uses a monotonic version counter so stale in-flight queries that started
 * before an invalidation never overwrite fresh cache state.
 */

const cache = new Map<string, unknown>();
let cacheVersion = 0;

export function getViewCacheVersion(): number {
  return cacheVersion;
}

export function getViewCache<T>(key: string): T | undefined {
  return cache.get(key) as T | undefined;
}

export function setViewCache<T>(key: string, value: T, expectedVersion: number): boolean {
  if (expectedVersion !== cacheVersion) {
    return false;
  }
  cache.set(key, value);
  return true;
}

export function invalidateViewCache(prefix?: string): void {
  cacheVersion += 1;
  if (!prefix) {
    cache.clear();
    return;
  }
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) {
      cache.delete(key);
    }
  }
}
