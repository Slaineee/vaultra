import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { MovieSummary } from "@/lib/types";

/** The IPC layer rejects with a plain string; make it one readable sentence. */
function describeListFailure(cause: unknown): string {
  const detail = cause instanceof Error ? cause.message : String(cause ?? "").trim();
  return detail ? `无法读取影片库列表：${detail}` : "无法读取影片库列表，请查看日志。";
}

/**
 * Movie list for one library.
 *
 * libraryMovies always holds the whole library, because the wall's filter
 * dropdowns derive their options from it. movies follows the debounced search:
 * the match runs in SQLite and only the hits travel over IPC.
 */
export function useMovies(libraryId: number | null, search: string) {
  // Tag the complete list with its library so a switch never paints the old
  // library under the new header while the next IPC request is in flight.
  const [libraryData, setLibraryData] = useState<{
    libraryId: number;
    movies: MovieSummary[];
  } | null>(null);
  // Tagged with the library it belongs to, so a switch never shows the
  // previous library's search hits while the new query is still in flight.
  const [searchMovies, setSearchMovies] = useState<{
    query: string;
    error?: string;
    libraryId: number;
    movies: MovieSummary[];
  } | null>(null);
  const [loading, setLoading] = useState(false);
  /**
   * Message of the last failed library load.
   *
   * A failed read used to fall through to an empty list, so the wall said "this
   * library has no movies" and offered a rescan even though the real problem was
   * that the list never arrived.
   */
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const libraryRequest = useRef(0);
  const searchRequest = useRef(0);
  const libraryCache = useRef(new Map<number, MovieSummary[]>());
  const libraryLoads = useRef(new Map<number, Promise<MovieSummary[]>>());
  /**
   * Shared movie metadata can be changed while another library's list is being
   * prefetched. The epoch prevents that older request from repopulating the
   * cache after all library caches were invalidated.
   */
  const cacheEpoch = useRef(0);

  const loadLibrary = useCallback((id: number) => {
    const cached = libraryCache.current.get(id);
    if (cached) {
      return Promise.resolve(cached);
    }
    const pending = libraryLoads.current.get(id);
    if (pending) {
      return pending;
    }
    const epoch = cacheEpoch.current;
    const request = api.listMovies(id).then((next) => {
      if (cacheEpoch.current === epoch) {
        libraryCache.current.set(id, next);
      }
      return next;
    });
    libraryLoads.current.set(id, request);
    void request.then(
      () => {
        if (libraryLoads.current.get(id) === request) {
          libraryLoads.current.delete(id);
        }
      },
      () => {
        if (libraryLoads.current.get(id) === request) {
          libraryLoads.current.delete(id);
        }
      },
    );
    return request;
  }, []);

  const preload = useCallback((id: number) => loadLibrary(id), [loadLibrary]);
  const getCached = useCallback((id: number) => libraryCache.current.get(id) ?? null, []);
  const invalidateAll = useCallback(() => {
    cacheEpoch.current += 1;
    libraryCache.current.clear();
    libraryLoads.current.clear();
    libraryRequest.current += 1;
    searchRequest.current += 1;
  }, []);

  const refresh = useCallback(async () => {
    const request = libraryRequest.current + 1;
    libraryRequest.current = request;
    const epoch = cacheEpoch.current;

    if (libraryId === null) {
      searchRequest.current += 1;
      setLibraryData(null);
      setSearchMovies(null);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const next = await api.listMovies(libraryId);
      // Only the newest request may write state: switching libraries leaves an
      // older answer in flight and it must not overwrite the new list.
      if (libraryRequest.current === request && cacheEpoch.current === epoch) {
        libraryCache.current.set(libraryId, next);
        setLibraryData({ libraryId, movies: next });
        setError(null);
      }
    } catch (cause) {
      if (libraryRequest.current === request && cacheEpoch.current === epoch) {
        setLibraryData({ libraryId, movies: [] });
        setError(describeListFailure(cause));
      }
    } finally {
      if (libraryRequest.current === request && cacheEpoch.current === epoch) {
        setLoading(false);
      }
    }
    setRefreshToken((token) => token + 1);
  }, [libraryId]);

  useEffect(() => {
    const request = libraryRequest.current + 1;
    libraryRequest.current = request;

    if (libraryId === null) {
      searchRequest.current += 1;
      setLibraryData(null);
      setSearchMovies(null);
      setError(null);
      setLoading(false);
      return;
    }

    const cached = libraryCache.current.get(libraryId);
    if (cached) {
      setLibraryData({ libraryId, movies: cached });
      setError(null);
      setLoading(false);
      setRefreshToken((token) => token + 1);
      return;
    }

    setLoading(true);
    void loadLibrary(libraryId)
      .then((next) => {
        if (libraryRequest.current === request) {
          setLibraryData({ libraryId, movies: next });
          setError(null);
        }
      })
      .catch((cause) => {
        if (libraryRequest.current === request) {
          setLibraryData({ libraryId, movies: [] });
          setError(describeListFailure(cause));
        }
      })
      .finally(() => {
        if (libraryRequest.current === request) {
          setLoading(false);
          setRefreshToken((token) => token + 1);
        }
      });
  }, [libraryId, loadLibrary]);

  useEffect(() => {
    const query = search.trim();
    if (libraryId === null || query === "") {
      searchRequest.current += 1;
      setSearchMovies(null);
      return;
    }

    const request = searchRequest.current + 1;
    searchRequest.current = request;
    api
      .listMovies(libraryId, query)
      .then((next) => {
        if (searchRequest.current === request) {
          setSearchMovies({ libraryId, query, movies: next });
        }
      })
      .catch((cause) => {
        if (searchRequest.current === request) {
          setSearchMovies({ libraryId, query, movies: [], error: describeListFailure(cause) });
        }
      });
  }, [libraryId, search, refreshToken]);

  const hits =
    searchMovies && searchMovies.libraryId === libraryId && searchMovies.query === search.trim()
      ? searchMovies
      : null;
  const libraryMovies =
    libraryId !== null && libraryData?.libraryId === libraryId
      ? libraryData.movies
      : libraryId !== null
        ? (libraryCache.current.get(libraryId) ?? [])
        : [];
  const cachedCurrentLibrary = libraryId !== null && libraryCache.current.has(libraryId);
  const loadingCurrentLibrary =
    loading ||
    (libraryId !== null && libraryData?.libraryId !== libraryId && !cachedCurrentLibrary);
  const currentError = libraryData?.libraryId === libraryId ? error : null;

  return {
    movies: search.trim() ? (hits?.movies ?? []) : libraryMovies,
    libraryMovies,
    loading: loadingCurrentLibrary || (libraryId !== null && !!search.trim() && !hits),
    error: currentError ?? hits?.error ?? null,
    refresh,
    invalidateAll,
    preload,
    getCached,
  };
}
