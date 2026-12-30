import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import type { Library, ManagementTab } from "@/lib/types";
import type { useMovies } from "./use-movies";

type LibraryData = Pick<ReturnType<typeof useMovies>, "preload" | "getCached">;

/** Keep the current wall visible until the destination list is in cache.
 * Toast actions can outlive both the operation and the selected library. */
export function useLibraryNavigation(
  libraries: Library[],
  selectedId: number | null,
  setSelectedId: (id: number) => void,
  { preload: preloadMovies, getCached: getCachedMovies }: LibraryData,
) {
  const [management, setManagement] = useState<{ id: number; tab: ManagementTab } | null>(null);
  const [pendingLibraryId, setPendingLibraryId] = useState<number | null>(null);
  const librarySelectionRequestRef = useRef(0);
  const available = useRef(libraries);
  available.current = libraries;
  const prefetchLibrary = useCallback(
    (libraryId: number) => {
      if (libraryId === selectedId) {
        return;
      }
      void preloadMovies(libraryId).catch(() => {});
    },
    [preloadMovies, selectedId],
  );

  const selectLibrary = useCallback(
    (libraryId: number) => {
      if (libraryId === selectedId) {
        librarySelectionRequestRef.current += 1;
        setPendingLibraryId(null);
        return;
      }

      const cached = getCachedMovies(libraryId);
      if (cached) {
        librarySelectionRequestRef.current += 1;
        setPendingLibraryId(null);
        setSelectedId(libraryId);
        return;
      }

      const request = librarySelectionRequestRef.current + 1;
      librarySelectionRequestRef.current = request;
      setPendingLibraryId(libraryId);
      void preloadMovies(libraryId)
        .then(() => {
          if (librarySelectionRequestRef.current === request) {
            if (
              available.current.some((row) => row.id === libraryId) &&
              getCachedMovies(libraryId)
            ) {
              setSelectedId(libraryId);
            } else {
              setManagement(null);
            }
            setPendingLibraryId(null);
          }
        })
        .catch((error) => {
          if (librarySelectionRequestRef.current === request) {
            setPendingLibraryId(null);
            setManagement(null);
            toast.error(`读取影片库失败：${error}`);
          }
        });
    },
    [getCachedMovies, preloadMovies, selectedId, setSelectedId],
  );

  const lastSelector = useRef(selectLibrary);
  lastSelector.current = selectLibrary;
  const manage = useCallback((id: number, tab: ManagementTab) => {
    if (!available.current.some((library) => library.id === id)) {
      toast.info("影片库已移除");
      return;
    }
    lastSelector.current(id);
    setManagement({ id, tab });
  }, []);
  return { management, setManagement, pendingLibraryId, prefetchLibrary, selectLibrary, manage };
}
