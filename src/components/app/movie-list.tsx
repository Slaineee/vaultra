import { useEffect } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Check,
  FolderOpen,
  Images,
  Pencil,
  Play,
  Sparkles,
  Star,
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
import { COVER_MODES, clampCoverSize, coverPathFor } from "@/lib/covers";
import { formatDuration } from "@/lib/format";
import type { CoverMode, MovieActions, MovieSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

const ROW_HEIGHT = 92;

type MovieListProps = {
  movies: MovieSummary[];
  mode: CoverMode;
  sizeIndex: number;
  loading: boolean;
  selectedId: number | null;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  actions: MovieActions;
  selectionMode: boolean;
  selectedIds: Set<number>;
  onToggleSelect: (movie: MovieSummary) => void;
};

export function MovieList({
  movies,
  mode,
  sizeIndex,
  loading,
  selectedId,
  scrollRef,
  actions,
  selectionMode,
  selectedIds,
  onToggleSelect,
}: MovieListProps) {
  const spec = COVER_MODES[mode];
  const cardWidth = spec.presets[clampCoverSize(sizeIndex)];
  const thumbWidth = Math.round(cardWidth * 0.42);
  const thumbHeight = Math.round(thumbWidth / spec.aspect);

  const virtualizer = useVirtualizer({
    count: movies.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [virtualizer, thumbWidth]);

  if (loading && movies.length === 0) {
    return (
      <div className="space-y-2 px-6 pt-4 pb-8">
        {Array.from({ length: 8 }).map((_, index) => (
          <Skeleton className="h-[84px] rounded-lg" key={index} />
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
          return (
            <div
              className="absolute inset-x-0"
              key={item.key}
              style={{ transform: `translateY(${item.start}px)`, height: ROW_HEIGHT }}
            >
              <ContextMenu>
                <ContextMenuTrigger asChild>
                  <div
                    className={cn(
                      "flex items-center gap-3 rounded-lg border bg-card py-2 pr-2 pl-3 transition-colors duration-150",
                      checked
                        ? "border-primary ring-1 ring-primary/50"
                        : movie.id === selectedId
                          ? "border-primary/60 ring-1 ring-primary/40"
                          : "border-border hover:bg-accent/50",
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
                      onClick={() =>
                        selectionMode ? onToggleSelect(movie) : actions.open(movie)
                      }
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left"
                    >
                      <span
                        className="relative shrink-0 overflow-hidden rounded-md border border-border bg-muted/50"
                        style={{ width: thumbWidth, height: thumbHeight }}
                      >
                        <CoverImage path={coverPathFor(movie, mode)} code={movie.code} />
                      </span>
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">
                            {movie.title?.trim() || movie.code}
                          </span>
                          {movie.favorite ? (
                            <Star
                              className="size-3.5 shrink-0 fill-current text-primary"
                              aria-hidden
                            />
                          ) : null}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                          {movie.code} · {formatDuration(movie.duration)} ·{" "}
                          {movie.file_count} 个文件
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
                </ContextMenuTrigger>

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
                  <ContextMenuItem
                    variant="destructive"
                    onSelect={() => actions.remove(movie)}
                  >
                    <Trash2 className="size-4" aria-hidden />
                    删除
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            </div>
          );
        })}
      </div>
    </div>
  );
}
