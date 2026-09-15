import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { MovieSummary } from "@/lib/types";

/**
 * Movie list for one library.
 *
 * libraryMovies always holds the whole library, because the wall's filter
 * dropdowns derive their options from it. movies follows the debounced search:
 * the match runs in SQLite and only the hits travel over IPC.
 */
export function useMovies(libraryId: number | null, search: string) {
  const [libraryMovies, setLibraryMovies] = useState<MovieSummary[]>([]);
  // Tagged with the library it belongs to, so a switch never shows the
  // previous library's search hits while the new query is still in flight.
  const [searchMovies, setSearchMovies] = useState<{
    libraryId: number;
    movies: MovieSummary[];
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);
  const libraryRequest = useRef(0);
  const searchRequest = useRef(0);

  const refresh = useCallback(async () => {
    const request = libraryRequest.current + 1;
    libraryRequest.current = request;

    if (libraryId === null) {
      searchRequest.current += 1;
      setLibraryMovies([]);
      setSearchMovies(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const next = await api.listMovies(libraryId);
      // Only the newest request may write state: switching libraries leaves an
      // older answer in flight and it must not overwrite the new list.
      if (libraryRequest.current === request) {
        setLibraryMovies(next);
      }
    } catch {
      if (libraryRequest.current === request) {
        setLibraryMovies([]);
      }
    } finally {
      if (libraryRequest.current === request) {
        setLoading(false);
      }
    }
    setRefreshToken((token) => token + 1);
  }, [libraryId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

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
          setSearchMovies({ libraryId, movies: next });
        }
      })
      .catch(() => {
        if (searchRequest.current === request) {
          setSearchMovies({ libraryId, movies: [] });
        }
      });
  }, [libraryId, search, refreshToken]);

  const hits =
    searchMovies && searchMovies.libraryId === libraryId ? searchMovies.movies : null;

  return {
    movies: hits ?? libraryMovies,
    libraryMovies,
    loading,
    refresh,
  };
}
