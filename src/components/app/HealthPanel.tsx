import { useMemo, useState } from "react";
import { ChevronRight, FolderSearch, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useResource } from "@/hooks/use-resource";
import { emptyFilter, HEALTH_CHECKS, matchesAdvanced, type AdvancedFilter } from "@/lib/filters";
import { pickVideoFile } from "@/lib/pickers";
import type { MovieSummary } from "@/lib/types";
import { Blank, Reading, ReadError } from "./ActionFeedback";

type Props = {
  libraryId: number;
  movies: MovieSummary[];
  refresh: () => Promise<void>;
  busy: boolean;
  onBusy: (v: boolean) => void;
  onFilter: (filter: AdvancedFilter, missing: number[]) => void;
  onPending: () => void;
  pending: number;
};
export function HealthPanel({
  libraryId,
  movies,
  refresh,
  busy,
  onBusy,
  onFilter,
  pending,
  onPending,
}: Props) {
  const checked = useResource(libraryId, () => api.checkLibraryFiles(libraryId));
  const [limit, setLimit] = useState(60);
  const missing = useMemo(() => new Set(checked.data?.map((row) => row.movie_id)), [checked.data]);
  const issues = useMemo(
    () =>
      HEALTH_CHECKS.map((check) => {
        const filter = { ...emptyFilter(), ...check.filter };
        return {
          name: check.label,
          filter,
          count: movies.filter((m) => matchesAdvanced(m, filter, missing)).length,
        };
      }),
    [movies, missing],
  );
  const byId = useMemo(() => new Map(movies.map((m) => [m.id, m])), [movies]);
  const recheck = async () => {
    onBusy(true);
    try {
      await Promise.all([checked.reload(), refresh()]);
    } finally {
      onBusy(false);
    }
  };
  const relink = async (file: number) => {
    onBusy(true);
    try {
      const path = await pickVideoFile();
      if (!path) return;
      await api.relinkFile(libraryId, file, path);
      await recheck();
      toast.success("已重新关联视频路径");
    } catch (error) {
      toast.error("重新定位失败", { description: String(error) });
    } finally {
      onBusy(false);
    }
  };
  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <div className="min-h-0 overflow-y-auto border-r py-4 pr-4">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 className="font-semibold">检查结果 · {movies.length} 部</h3>
          <Button
            variant="secondary"
            size="xs"
            disabled={busy || checked.loading}
            onClick={() => void recheck()}
          >
            <RefreshCw strokeWidth={1.5} aria-hidden data-icon="inline-start" />
            重新检查
          </Button>
        </div>
        <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
          选择检查项可在封面墙中查看对应影片。同一部影片可能符合多项。
        </p>
        <Button
          className="w-full justify-start"
          disabled={!pending || busy}
          variant="ghost"
          onClick={onPending}
        >
          待处理文件<span className="ml-auto tabular-nums">{pending} 个</span>
          <ChevronRight aria-hidden strokeWidth={1.5} />
        </Button>
        {issues.map(({ name, filter, count }) => (
          <Button
            key={name}
            className="w-full justify-start"
            disabled={busy || !count}
            variant="ghost"
            onClick={() => onFilter(filter, [...missing])}
          >
            {name}
            <span className="ml-auto text-primary tabular-nums">
              {filter.files === "missing" && !checked.data ? "待检查" : count + " 部"}
            </span>
            <ChevronRight data-icon="inline-end" aria-hidden strokeWidth={1.5} />
          </Button>
        ))}
      </div>
      <div className="min-w-0 overflow-y-auto py-4 pr-1 pl-5">
        <h3 className="mt-1 font-semibold">
          失联文件{checked.data ? " · " + checked.data.length : ""}
        </h3>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          请先检查硬盘连接。整个目录变更时，可在“迁移与备份”中重新指定根目录。扫描会保留失联记录。
        </p>
        {checked.error ? (
          <ReadError message={checked.error} retry={checked.reload} />
        ) : !checked.data ? (
          <Reading label="正在核对视频路径" />
        ) : checked.data.length ? (
          <div className="mt-2 divide-y">
            {checked.data.slice(0, limit).map((row) => (
              <div className="flex min-w-0 items-center gap-3 py-3" key={row.file_id}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{byId.get(row.movie_id)?.code}</p>
                  <p className="mt-1 text-xs leading-relaxed break-all text-muted-foreground select-text">
                    {row.path}
                  </p>
                </div>
                <Button
                  size="sm"
                  disabled={busy}
                  variant="secondary"
                  onClick={() => void relink(row.file_id)}
                >
                  <FolderSearch data-icon="inline-start" strokeWidth={1.5} aria-hidden />
                  重新定位
                </Button>
              </div>
            ))}
            {limit < checked.data.length && (
              <Button variant="ghost" onClick={() => setLimit((n) => n + 60)}>
                显示更多
              </Button>
            )}
          </div>
        ) : (
          <Blank title="没有失联文件">已登记的视频路径均可访问。</Blank>
        )}
      </div>
    </div>
  );
}
