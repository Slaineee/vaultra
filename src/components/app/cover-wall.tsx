import { useEffect } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { CoverCard } from "@/components/app/cover-card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  COVER_GAP,
  type CoverLayout,
} from "@/hooks/use-cover-layout";
import { COVER_MODES } from "@/lib/covers";
import type { CoverMode, MovieActions, MovieSummary } from "@/lib/types";

/** `mt-2` plus the fixed caption block in `CoverCard`. */
const CAPTION_HEIGHT = 42;

type CoverWallProps = {
  movies: MovieSummary[];
  mode: CoverMode;
  layout: CoverLayout;
  loading: boolean;
  selectedId: number | null;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  actions: MovieActions;
  selectionMode: boolean;
  selectedIds: Set<number>;
  coverRevision: string | number;
  onToggleSelect: (movie: MovieSummary) => void;
};

export function CoverWall({
  movies,
  mode,
  layout,
  loading,
  selectedId,
  scrollRef,
  actions,
  selectionMode,
  selectedIds,
  coverRevision,
  onToggleSelect,
}: CoverWallProps) {
  const spec = COVER_MODES[mode];
  const { cardWidth, effectiveColumns } = layout;
  const mediaHeight = Math.round(cardWidth / spec.aspect);
  const rowHeight = mediaHeight + CAPTION_HEIGHT + COVER_GAP;
  const rowCount = Math.ceil(movies.length / effectiveColumns);

  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 3,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [effectiveColumns, rowHeight, virtualizer]);

  return (
    <div className="px-6 pt-4 pb-8">
      {loading && movies.length === 0 ? (
        <div
          className="grid gap-4"
          style={{
            gridTemplateColumns: `repeat(${effectiveColumns}, ${cardWidth}px)`,
          }}
        >
          {Array.from({ length: 12 }).map((_, index) => (
            <Skeleton
              className="rounded-lg"
              key={index}
              style={{ height: mediaHeight + CAPTION_HEIGHT }}
            />
          ))}
        </div>
      ) : (
        <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((row) => {
            const start = row.index * effectiveColumns;
            const rowMovies = movies.slice(start, start + effectiveColumns);
            return (
              <div
                className="absolute inset-x-0 grid"
                key={`${effectiveColumns}-${row.key}`}
                style={{
                  transform: `translateY(${row.start}px)`,
                  gap: COVER_GAP,
                  gridTemplateColumns: `repeat(${effectiveColumns}, ${cardWidth}px)`,
                }}
              >
                {rowMovies.map((movie) => (
                  <CoverCard
                    key={movie.id}
                    actions={actions}
                    checked={selectedIds.has(movie.id)}
                    coverRevision={coverRevision}
                    mode={mode}
                    movie={movie}
                    selectionMode={selectionMode}
                    selected={movie.id === selectedId}
                    onToggleSelect={onToggleSelect}
                  />
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
