import { useCallback, useEffect, useRef, useState } from 'react';
import { getViewCache, getViewCacheVersion, setViewCache } from '../local/viewCache';

interface UseCachedQueryOptions<T> {
  cacheKey: string;
  query: () => Promise<T>;
  deps?: ReadonlyArray<unknown>;
  onError?: (err: unknown) => void;
}

/**
 * Lightweight SWR hook backed by local in-memory viewCache:
 * - Instant initial render from cache (zero skeleton flash on tab switches)
 * - Unmount guard + request race protection
 * - Cache version guard: if invalidateViewCache() fires mid-query, discards
 *   stale result without polluting cache and automatically re-fetches fresh data
 */
export function useCachedQuery<T>({
  cacheKey,
  query,
  deps = [],
  onError,
}: UseCachedQueryOptions<T>) {
  const initialCached = getViewCache<T>(cacheKey);
  const [data, setData] = useState<T | null>(initialCached ?? null);
  const [loading, setLoading] = useState(!initialCached);
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const queryRef = useRef(query);
  const onErrorRef = useRef(onError);
  queryRef.current = query;
  onErrorRef.current = onError;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
    };
  }, []);

  const runLoad = useCallback(
    async (retryDepth = 0): Promise<void> => {
      const reqId = ++requestIdRef.current;
      const startVersion = getViewCacheVersion();
      const cachedNow = getViewCache<T>(cacheKey);
      if (cachedNow !== undefined) {
        setData(cachedNow);
        setLoading(false);
      } else {
        setLoading(true);
      }

      try {
        const fresh = await queryRef.current();
        if (!mountedRef.current || reqId !== requestIdRef.current) return;

        // If a mutation invalidated the cache while this query was in-flight,
        // discard the stale result and immediately re-query fresh state.
        if (startVersion !== getViewCacheVersion()) {
          if (retryDepth < 2) {
            await runLoad(retryDepth + 1);
          }
          return;
        }

        setViewCache<T>(cacheKey, fresh, startVersion);
        setData(fresh);
      } catch (err) {
        if (!mountedRef.current || reqId !== requestIdRef.current) return;
        onErrorRef.current?.(err);
      } finally {
        if (mountedRef.current && reqId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [cacheKey],
  );

  const reload = useCallback(() => runLoad(0), [runLoad]);

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload, ...deps]);

  return { data, setData, loading, reload };
}
