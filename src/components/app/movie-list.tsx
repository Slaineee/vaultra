import { useEffect } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Check,
  FolderOpen,
  Images,
  Pencil,
  Play,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { CoverImage } from "@/components/app/cover-image";
import type { CoverLayout } from "@/hooks/use-cover-layout";
import { COVER_MODES, coverPathFor } from "@/lib/covers";
import { formatDuration } from "@/lib/format";
import type { CoverMode, MovieActions, MovieSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

const MIN_ROW_CONTENT_HEIGHT = 84;
const ROW_GAP = 8;
const ROW_VERTICAL_PADDING = 16;
const ROW_FRAME_HEIGHT = 2;

type MovieListProps = {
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

function movieMenu(movie: MovieSummary, actions: MovieActions) {
  return (
    <ContextMenuContent className="w-52">
      <ContextMenuItem onSelect={() => actions.play(movie)}>
        <Play className="size-4" aria-hidden />
        播放
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => actions.scrape(movie)}>
        <Sparkles className="size-4" aria-hidden />
        刮削信息
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => actions.edit(movie)}>
        <Pencil className="size-4" aria-hidden />
        修改信息
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => actions.revealLocation(movie)}>
        <FolderOpen className="size-4" aria-hidden />
        打开位置
      </ContextMenuItem>
      <ContextMenuSub>
        <ContextMenuSubTrigger>
          <Images className="size-4" aria-hidden />
          查看封面
        </ContextMenuSubTrigger>
        <ContextMenuSubContent className="w-40">
          <ContextMenuItem
            disabled={!movie.cover_portrait}
            onSelect={() => actions.openCover(movie, "portrait")}
          >
            竖版
          </ContextMenuItem>
          <ContextMenuItem
            disabled={!movie.cover_landscape}
            onSelect={() => actions.openCover(movie, "landscape")}
          >
            横版
          </ContextMenuItem>
        </ContextMenuSubContent>
      </ContextMenuSub>
      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" onSelect={() => actions.remove(movie)}>
        <Trash2 className="size-4" aria-hidden />
        删除
      </ContextMenuItem>
    </ContextMenuContent>
  );
}

export function MovieList({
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
}: MovieListProps) {
  const spec = COVER_MODES[mode];
  const { cardWidth } = layout;
  const thumbWidth = Math.round(cardWidth * 0.42);
  const thumbHeight = Math.round(thumbWidth / spec.aspect);
  const rowContentHeight = Math.max(
    MIN_ROW_CONTENT_HEIGHT,
    thumbHeight + ROW_VERTICAL_PADDING,
  );
  const rowHeight = rowContentHeight + ROW_FRAME_HEIGHT + ROW_GAP;

  const virtualizer = useVirtualizer({
    count: movies.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 8,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [virtualizer, rowHeight]);

  if (loading && movies.length === 0) {
    return (
      <div className="space-y-2 px-6 pt-4 pb-8">
        {Array.from({ length: 8 }).map((_, index) => (
          <Skeleton
            className="rounded-lg"
            key={index}
            style={{ height: rowContentHeight }}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="px-6 pt-4 pb-8">
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((item) => {
          const movie = movies[item.index];
          const checked = selectedIds.has(movie.id);

          const row = (
            <div
              className={cn(
                "group/row flex items-center gap-3 rounded-lg border bg-card/92 py-2 pr-2 pl-3 shadow-[inset_0_1px_0_rgb(255_255_255_/_2%)] transition-[background-color,border-color,box-shadow] duration-200 ease-out",
                checked
                  ? "border-primary ring-1 ring-primary/50 shadow-[0_12px_28px_rgb(0_0_0_/_24%)]"
                  : movie.id === selectedId
                    ? "border-primary/60 ring-1 ring-primary/40 shadow-[0_12px_28px_rgb(0_0_0_/_24%)]"
                    : "border-border hover:border-primary/25 hover:bg-accent/50 hover:shadow-[0_10px_26px_rgb(0_0_0_/_20%)]",
              )}
            >
              {selectionMode ? (
                <span
                  aria-hidden
                  className={cn(
                    "grid size-5 shrink-0 place-items-center rounded-full border",
                    checked
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border text-transparent",
                  )}
                >
                  <Check className="size-3.5" strokeWidth={2.5} />
                </span>
              ) : null}

              <button
                type="button"
                aria-label={
                  selectionMode
                    ? `${checked ? "取消选择" : "选择"} ${movie.code}`
                    : `打开 ${movie.code} 详情`
                }
                onClick={() => (selectionMode ? onToggleSelect(movie) : actions.open(movie))}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left"
              >
                <span
                  className="relative shrink-0 overflow-hidden rounded-md border border-border bg-muted/50"
                  style={{ width: thumbWidth, height: thumbHeight }}
                >
                  <CoverImage
                    className="transition-transform duration-300 ease-out group-hover/row:scale-[1.04]"
                    path={coverPathFor(movie, mode)}
                    code={movie.code}
                    revision={coverRevision}
                  />
                </span>
                <span className="min-w-0">
                  <span className="truncate text-sm font-medium">
                    {movie.title?.trim() || movie.code}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                    {movie.code} · {formatDuration(movie.duration)} · {movie.file_count} 个文件
                    {movie.series ? ` · ${movie.series}` : ""}
                  </span>
                </span>
              </button>

              <span className="hidden max-w-[160px] shrink-0 truncate text-xs text-muted-foreground sm:block">
                {movie.maker ?? movie.studio ?? ""}
              </span>

              {!selectionMode ? (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`播放 ${movie.code}`}
                  onClick={() => actions.play(movie)}
                >
                  <Play className="size-4" aria-hidden />
                </Button>
              ) : null}
            </div>
          );

          return (
            <div
              className="absolute inset-x-0"
              key={item.key}
              style={{ transform: `translateY(${item.start}px)`, height: rowHeight }}
            >
              {selectionMode ? (
                row
              ) : (
                <ContextMenu>
                  <ContextMenuTrigger asChild>{row}</ContextMenuTrigger>
                  {movieMenu(movie, actions)}
                </ContextMenu>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
