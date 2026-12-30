import { useCallback, useEffect, useRef, useState } from "react";

/** Keep reads local to their dialog and reject late responses after navigation.
 * A refresh for the same key keeps the previous rows until the next read. */
export function useResource<T>(key: string | number | null, request: () => Promise<T>) {
  const [result, set] = useState<{ key: typeof key; data?: T; error?: string; loading: boolean }>({
    key: null,
    loading: false,
  });
  const latest = useRef(request);
  latest.current = request;
  const token = useRef(0);
  const reload = useCallback(async () => {
    const seq = ++token.current;
    if (key === null) {
      set({ key: null, loading: false });
      return;
    }
    set((old) => ({ key, data: old.key === key ? old.data : undefined, loading: true }));
    try {
      const data = await latest.current();
      if (seq === token.current) set({ key, data, loading: false });
    } catch (error) {
      if (seq === token.current)
        set({ key, error: error instanceof Error ? error.message : String(error), loading: false });
    }
  }, [key]);
  useEffect(() => {
    void reload();
    return () => {
      token.current++;
    };
  }, [reload]);
  return result.key === key
    ? { ...result, reload }
    : { key, loading: key !== null, data: undefined, error: undefined, reload };
}
