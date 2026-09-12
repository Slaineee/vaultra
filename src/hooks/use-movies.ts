import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { MovieSummary } from "@/lib/types";

export function useMovies(libraryId: number | null) {
  const [movies, setMovies] = useState<MovieSummary[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (libraryId === null) {
      setMovies([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      setMovies(await api.listMovies(libraryId));
    } catch {
      setMovies([]);
    } finally {
      setLoading(false);
    }
  }, [libraryId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { movies, loading, refresh, setMovies };
}
