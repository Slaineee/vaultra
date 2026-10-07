import { useCallback, useEffect, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { CoverCard } from "@/components/app/cover-card";
import { Skeleton } from "@/components/ui/skeleton";
import { COVER_MODES, clampCoverSize } from "@/lib/covers";
import type { CoverMode, MovieActions, MovieSummary } from "@/lib/types";

const GAP = 16;
/** `mt-2` plus the fixed caption block in `CoverCard`. */
const CAPTION_HEIGHT = 42;

type CoverWallProps = {
  movies: MovieSummary[];
  mode: CoverMode;
  sizeIndex: number;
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
  sizeIndex,
  loading,
  selectedId,
  scrollRef,
  actions,
  selectionMode,
  selectedIds,
  coverRevision,
  onToggleSelect,
}: CoverWallProps) {
  const [width, setWidth] = useState(0);
  const observerRef = useRef<ResizeObserver | null>(null);

  // Callback ref: the wall container mounts after the first (loading) render.
  const containerRef = useCallback((element: HTMLDivElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;

    if (!element) {
      return;
    }
    const update = () => setWidth(element.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    observerRef.current = observer;
  }, []);

  const spec = COVER_MODES[mode];
  const cardWidth = spec.presets[clampCoverSize(sizeIndex)];
  const columns = Math.max(1, Math.floor((width + GAP) / (cardWidth + GAP)));
  const mediaHeight = Math.round(cardWidth / spec.aspect);
  const rowHeight = mediaHeight + CAPTION_HEIGHT + GAP;
  const rowCount = Math.ceil(movies.length / columns);

  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 3,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [virtualizer, rowHeight, columns]);

  return (
    <div ref={containerRef} className="px-6 pt-4 pb-8">
      {loading && movies.length === 0 ? (
        <div
          className="grid gap-4"
          style={{ gridTemplateColumns: `repeat(auto-fill, ${cardWidth}px)` }}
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
            const start = row.index * columns;
            const rowMovies = movies.slice(start, start + columns);
            return (
              <div
                className="absolute inset-x-0 grid"
                key={row.key}
                style={{
                  transform: `translateY(${row.start}px)`,
                  gap: GAP,
                  gridTemplateColumns: `repeat(${columns}, minmax(0, ${cardWidth}px))`,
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
