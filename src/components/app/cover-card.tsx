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
import { CoverImage } from "@/components/app/cover-image";
import { COVER_MODES, coverPathFor } from "@/lib/covers";
import { formatClock } from "@/lib/format";
import type { CoverMode, MovieActions, MovieSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

type CoverCardProps = {
  movie: MovieSummary;
  mode: CoverMode;
  selected: boolean;
  selectionMode: boolean;
  checked: boolean;
  actions: MovieActions;
  onToggleSelect: (movie: MovieSummary) => void;
};

export function CoverCard({
  movie,
  mode,
  selected,
  selectionMode,
  checked,
  actions,
  onToggleSelect,
}: CoverCardProps) {
  const spec = COVER_MODES[mode];
  const cover = coverPathFor(movie, mode);
  const title = movie.title?.trim() || movie.code;
  const meta = movie.title?.trim()
    ? [movie.code, movie.maker ?? movie.series ?? movie.studio ?? `${movie.file_count} 个文件`]
        .filter(Boolean)
        .join(" · ")
    : `${movie.file_count} 个文件`;

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="group relative">
          <div
            className={cn(
              "relative w-full overflow-hidden rounded-lg border bg-muted/50",
              spec.aspectClass,
              checked
                ? "border-primary ring-2 ring-primary/60"
                : selected
                  ? "border-primary/70 ring-1 ring-primary/50"
                  : "border-border",
            )}
          >
            <CoverImage path={cover} code={movie.code} />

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
              className="absolute inset-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
            />

            {selectionMode ? (
              <span
                aria-hidden
                className={cn(
                  "pointer-events-none absolute top-2 left-2 grid size-5 place-items-center rounded-full border transition-colors duration-150",
                  checked
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-white/60 bg-black/45 text-transparent",
                )}
              >
                <Check className="size-3.5" strokeWidth={2.5} />
              </span>
            ) : movie.favorite ? (
              <span className="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-background/80 px-2 py-0.5 text-[11px] font-medium text-primary">
                <Star className="size-3 fill-current" aria-hidden />
                已收藏
              </span>
            ) : null}

            {movie.watched_at ? (
              <span className="pointer-events-none absolute top-2 right-2 rounded-full bg-background/80 px-2 py-0.5 text-[11px] text-muted-foreground">
                已看
              </span>
            ) : null}

            {!selectionMode ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/85 via-black/35 to-transparent p-2 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100">
                <span className="truncate text-[11px] text-white/85">
                  {formatClock(movie.duration)}
                </span>
                <Button
                  aria-label={`播放 ${movie.code}`}
                  className="pointer-events-auto"
                  size="icon-sm"
                  variant="secondary"
                  onClick={() => actions.play(movie)}
                >
                  <Play className="size-3.5" aria-hidden />
                </Button>
              </div>
            ) : null}
          </div>

          <div className="mt-2 flex h-[34px] flex-col gap-0.5">
            <p className="truncate text-[13px] leading-[18px] font-medium" title={title}>
              {title}
            </p>
            <p className="truncate text-[11px] leading-[16px] text-muted-foreground" title={meta}>
              {meta}
            </p>
          </div>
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
        <ContextMenuItem variant="destructive" onSelect={() => actions.remove(movie)}>
          <Trash2 className="size-4" aria-hidden />
          删除
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
