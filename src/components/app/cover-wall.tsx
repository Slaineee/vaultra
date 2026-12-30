import { useLayoutEffect, useRef, type CSSProperties, type RefObject } from "react";
import { animate } from "motion/react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { CoverCard } from "./cover-card";
import { MovieListRow } from "./movie-list";
import { MovieMenu } from "./MovieMenu";
import { Skeleton } from "@/components/ui/skeleton";
import { COVER_GAP, type CoverLayout } from "@/hooks/use-cover-layout";
import { useAppearance } from "@/hooks/use-motion-mode";
import { COVER_MODES } from "@/lib/covers";
import { fade } from "@/lib/motion";
import type { CoverMode, MovieActions, MovieSummary, ViewMode } from "@/lib/types";

const CAPTION_HEIGHT = 46;
const LIST_HEIGHT = 88;

type CoverWallProps = {
  movies: MovieSummary[];
  mode: CoverMode;
  view: ViewMode;
  layout: CoverLayout;
  loading: boolean;
  libraryId: number;
  scrollMargin: number;
  selectedId: number | null;
  scrollRef: RefObject<HTMLDivElement | null>;
  actions: MovieActions;
  selectionMode: boolean;
  selectedIds: Set<number>;

  onToggleSelect: (movie: MovieSummary) => void;
};

type Anchor = {
  height: number;
  columns: number;
  index: number;
  fraction: number;
  top: number;
};

/** A single virtualizer keeps one scroll host and logical anchor across views.
 * Only TanStack positions the rows. The collection itself fades once on change. */
export function CoverWall({
  movies,
  mode,
  view,
  layout,
  loading,
  selectedId,
  scrollRef,
  scrollMargin,
  libraryId,
  actions,
  selectionMode,
  selectedIds,
  onToggleSelect,
}: CoverWallProps) {
  const { reduced } = useAppearance();
  const grid = view === "grid";
  const { cardWidth, effectiveColumns } = layout;
  const columns = grid ? effectiveColumns : 1;
  const mediaHeight = Math.round(cardWidth / COVER_MODES[mode].aspect);
  const rowHeight = grid ? mediaHeight + CAPTION_HEIGHT + COVER_GAP : LIST_HEIGHT;
  const count = Math.ceil(movies.length / columns);
  const layer = useRef<HTMLDivElement>(null);
  const anchor = useRef<Anchor | null>(null);

  const virtualizer = useVirtualizer({
    count,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: grid ? 2 : 6,
    scrollMargin,
  });

  useLayoutEffect(() => {
    const host = scrollRef.current;
    if (!host) return;
    const previous = anchor.current;
    // scrollOffset retains the pre-resize offset even when the browser has
    // clamped scrollTop to a shorter container during this layout pass.
    const top = virtualizer.scrollOffset ?? host.scrollTop;
    const retain = previous && Math.abs(previous.top - top) < 1;
    const position = previous ? top / previous.height : 0;
    const index = retain ? previous.index : Math.floor(position) * (previous?.columns ?? 1);
    const fraction = retain ? previous.fraction : position % 1;
    virtualizer.measure();
    const next = (Math.floor(index / columns) + fraction) * rowHeight;
    if (previous && top > 0 && Math.abs(next - top) >= 1) host.scrollTop = next;
    anchor.current = { height: rowHeight, columns, index, fraction, top: host.scrollTop };
  }, [columns, rowHeight, scrollMargin, scrollRef, virtualizer]);

  useLayoutEffect(() => {
    if (reduced || !layer.current) return;
    const transition = animate(layer.current, { opacity: [0.72, 1] }, fade);
    return () => transition.cancel();
  }, [view, mode, libraryId, reduced]);

  const Item = grid ? CoverCard : MovieListRow;
  const sizes = {
    "--media-height": mediaHeight + "px",
    "--row-gap": COVER_GAP + "px",
    "--caption-height": CAPTION_HEIGHT + "px",
    "--columns": columns,
    "--list-height": LIST_HEIGHT + "px",
    height: virtualizer.getTotalSize(),
  } as CSSProperties;

  if (loading && !movies.length) {
    return (
      <div
        className="collection-skeleton"
        role="status"
        style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}
      >
        <span className="sr-only">正在读取影片…</span>
        {Array.from({ length: grid ? columns * 2 : 8 }, (_, index) => (
          <Skeleton key={index} style={{ height: grid ? mediaHeight : LIST_HEIGHT - 8 }} />
        ))}
      </div>
    );
  }

  return (
    <MovieMenu actions={actions} movies={movies} disabled={selectionMode}>
      <div className="movie-layer" data-view={view} ref={layer} style={sizes}>
        {virtualizer.getVirtualItems().map((row) => {
          const start = row.index * columns;
          return (
            <div
              className="movie-line"
              key={row.key}
              style={{ transform: `translateY(${row.start - scrollMargin}px)` }}
            >
              {movies.slice(start, start + columns).map((movie, offset) => (
                <Item
                  key={movie.id}
                  index={start + offset}
                  actions={actions}
                  checked={selectedIds.has(movie.id)}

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
    </MovieMenu>
  );
}
