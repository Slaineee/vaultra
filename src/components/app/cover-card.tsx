import { Play, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CoverImage } from "@/components/app/cover-image";
import { COVER_MODES, coverPathFor } from "@/lib/covers";
import { formatClock } from "@/lib/format";
import type { CoverMode, MovieSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

type CoverCardProps = {
  movie: MovieSummary;
  mode: CoverMode;
  selected: boolean;
  onOpen: (movie: MovieSummary) => void;
  onPlay: (movie: MovieSummary) => void;
};

export function CoverCard({ movie, mode, selected, onOpen, onPlay }: CoverCardProps) {
  const spec = COVER_MODES[mode];
  const cover = coverPathFor(movie, mode);
  const title = movie.title?.trim() || movie.code;
  const meta = movie.title?.trim()
    ? [movie.code, movie.maker ?? movie.series ?? movie.studio ?? `${movie.file_count} 个文件`]
        .filter(Boolean)
        .join(" · ")
    : `${movie.file_count} 个文件`;

  return (
    <div className="group relative">
      <div
        className={cn(
          "relative w-full overflow-hidden rounded-lg border bg-muted/50",
          spec.aspectClass,
          selected ? "border-primary/70 ring-1 ring-primary/50" : "border-border",
        )}
      >
        <CoverImage path={cover} code={movie.code} />

        <button
          type="button"
          aria-label={`打开 ${movie.code} 详情`}
          onClick={() => onOpen(movie)}
          className="absolute inset-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
        />

        {movie.favorite ? (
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

        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/85 via-black/35 to-transparent p-2 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100">
          <span className="truncate text-[11px] text-white/85">
            {formatClock(movie.duration)}
          </span>
          <Button
            aria-label={`播放 ${movie.code}`}
            className="pointer-events-auto"
            size="icon-sm"
            variant="secondary"
            onClick={() => onPlay(movie)}
          >
            <Play className="size-3.5" aria-hidden />
          </Button>
        </div>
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
  );
}
