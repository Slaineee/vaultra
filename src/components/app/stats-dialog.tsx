import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCount, formatDuration } from "@/lib/format";
import type { LibraryStats } from "@/lib/types";

type StatsDialogProps = {
  open: boolean;
  stats: LibraryStats | null;
  loading: boolean;
  onOpenChange: (open: boolean) => void;
};

function percent(value: number, total: number) {
  return total > 0 ? Math.round((value / total) * 100) : 0;
}

export function StatsDialog({ open, stats, loading, onOpenChange }: StatsDialogProps) {
  const cards: Array<[string, string]> = stats
    ? [
        ["影片总数", formatCount(stats.total_movies)],
        ["文件总数", formatCount(stats.total_files)],
        ["已收藏", formatCount(stats.favorite_movies)],
        ["已看", formatCount(stats.watched_movies)],
        ["有封面", formatCount(stats.with_cover)],
        ["缺封面", formatCount(stats.without_cover)],
      ]
    : [];

  const bars: Array<[string, number]> = stats
    ? [
        ["封面覆盖率", percent(stats.with_cover, stats.total_movies)],
        ["收藏率", percent(stats.favorite_movies, stats.total_movies)],
        ["观看率", percent(stats.watched_movies, stats.total_movies)],
      ]
    : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>资料库统计</DialogTitle>
          <DialogDescription>
            {stats
              ? `当前影片库共 ${formatDuration(stats.total_duration)} 时长`
              : "正在统计当前影片库"}
          </DialogDescription>
        </DialogHeader>

        {loading && !stats ? (
          <div className="grid gap-2 sm:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton className="h-[68px] rounded-lg" key={index} />
            ))}
          </div>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-3">
              {cards.map(([label, value]) => (
                <div
                  className="rounded-lg border border-border bg-card/60 px-3 py-2.5"
                  key={label}
                >
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="mt-1 font-display text-xl font-semibold tabular-nums">
                    {value}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-3">
              {bars.map(([label, value]) => (
                <div className="flex items-center gap-3" key={label}>
                  <span className="w-24 shrink-0 text-xs text-muted-foreground">
                    {label}
                  </span>
                  <Progress className="h-1.5 flex-1" value={value} />
                  <span className="w-12 shrink-0 text-right text-xs tabular-nums">
                    {value}%
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
