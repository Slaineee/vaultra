import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import {
  ALL,
  emptyFilter,
  filterMovies,
  indexFacets,
  selectionInView,
  type GroupFilter,
  type AdvancedFilter,
} from "@/lib/filters";
import type { MovieSummary, SortKey } from "@/lib/types";
import { useMovies } from "./use-movies";
import { useDebouncedValue } from "./use-debounced-value";

export function useCollection(id: number | null, sort: SortKey) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<GroupFilter>(ALL);
  const [filter, setFilter] = useState(emptyFilter);
  const [missing, setMissing] = useState<Set<number>>(() => new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const debounced = useDebouncedValue(query.trim(), 160);
  const data = useMovies(id, query.trim() ? debounced : "");
  const { movies, libraryMovies } = data;
  const verifying = useRef(0);
  const facets = useMemo(() => indexFacets(libraryMovies), [libraryMovies]);
  const visibleMovies = useMemo(
    () => filterMovies(movies, group, filter, missing, sort),
    [filter, group, missing, movies, sort],
  );
  const searching = !!query.trim() && query.trim() !== debounced;
  const selectedMovies = useMemo(
    () =>
      !searching && !data.loading && selectedIds.size
        ? selectionInView(visibleMovies, selectedIds)
        : [],
    [searching, data.loading, visibleMovies, selectedIds],
  );
  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);
  const clearFilters = useCallback(() => {
    verifying.current++;
    setFilter(emptyFilter());
    setQuery("");
    setGroup(ALL);
  }, []);
  const toggleSelectionMode = useCallback(() => {
    clearSelection();
    setSelectionMode((current) => !current);
  }, [clearSelection]);
  const toggleSelect = useCallback((movie: MovieSummary) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(movie.id)) next.delete(movie.id);
      else next.add(movie.id);
      return next;
    });
  }, []);
  const apply = useCallback(
    async (next: AdvancedFilter, text: string, scope: GroupFilter, missingIds?: number[]) => {
      const request = ++verifying.current;
      if (next.files === "missing" && id !== null) {
        try {
          const ids = missingIds ?? (await api.checkLibraryFiles(id)).map((f) => f.movie_id);
          if (request !== verifying.current) return false;
          setMissing(new Set(ids));
        } catch (error) {
          toast.error("检查文件失败", { description: String(error) });
          return false;
        }
      }
      setFilter(next);
      setQuery(text);
      setGroup(scope);
      return true;
    },
    [id],
  );
  useEffect(() => {
    clearFilters();
    setSelectionMode(false);
    clearSelection();
    setMissing(new Set());
  }, [id, clearSelection, clearFilters]);
  const recheckMissing = useCallback(async () => {
    if (filter.files !== "missing" || id === null) return;
    const seq = ++verifying.current;
    try {
      const rows = await api.checkLibraryFiles(id);
      if (seq === verifying.current) setMissing(new Set(rows.map((r) => r.movie_id)));
    } catch (error) {
      toast.error("重新检查失联文件失败", { description: String(error) });
    }
  }, [filter.files, id]);
  // Strip hidden ids as soon as the query resolves. Count, scrape and delete
  // always use the same visible snapshot, including during a pending search.
  useEffect(() => {
    if (!searching && !data.loading && selectedMovies.length !== selectedIds.size) {
      setSelectedIds(new Set(selectedMovies.map((m) => m.id)));
    }
  }, [data.loading, searching, selectedMovies, selectedIds.size]);
  useEffect(() => {
    if (!selectionMode) return;
    const handle = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        !document.querySelector('[role="dialog"],[role="menu"],[role="listbox"]')
      ) {
        setSelectionMode(false);
        clearSelection();
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [selectionMode, clearSelection]);
  return {
    ...data,
    recheckMissing,
    visibleMovies,
    facets,
    query,
    setQuery,
    group,
    setGroup,
    filter,
    apply,
    clearFilters,
    selectionMode,
    toggleSelectionMode,
    selectedIds,
    selectedMovies,
    clearSelection,
    toggleSelect,
    selectAll: () => setSelectedIds(new Set(visibleMovies.map((m) => m.id))),
    searching: searching || data.loading,
  };
}
