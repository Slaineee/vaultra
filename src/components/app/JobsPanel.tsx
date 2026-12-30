import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, RefreshCw, RotateCw, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useResource } from "@/hooks/use-resource";
import { ITEM_STATES, JOB_STATES, retryTargets, taskTime } from "@/lib/jobs";
import { SOURCE_NAMES } from "@/lib/preferences";
import type { JobItem, ScrapeJob, ScrapeSource } from "@/lib/types";
import { Blank, ReadError, Reading } from "./ActionFeedback";

export type JobActions = {
  libraryId: number;
  source: ScrapeSource;
  scraping: boolean;
  verified: boolean;
  onStop: () => void;
  onBatch: (ids: number[]) => void;
  onSingle: (item: JobItem) => void;
  onVerify: () => void;
};

function Results({ job, ...props }: JobActions & { job: ScrapeJob }) {
  const { source, libraryId, scraping, verified, onBatch, onSingle, onVerify } = props;
  const [mode, setMode] = useState("issues");
  const [text, setText] = useState("");
  const [limit, setLimit] = useState(80);
  const result = useResource(job.id + ":" + job.done + ":" + job.status, () =>
    api.scrapeResults(libraryId, job.id),
  );
  if (result.error) return <ReadError message={result.error} retry={result.reload} />;
  if (!result.data) return <Reading />;
  const rows = result.data;
  const failed = retryTargets(rows, "failed");
  const remainder = retryTargets(rows, "pending");
  const hasIssues = rows.some((i) => i.status !== "success");
  const showAll = !hasIssues || mode === "all";
  const visible = rows.filter(
    (r) =>
      (showAll || r.status !== "success") &&
      r.code.toLowerCase().includes(text.trim().toLowerCase()),
  );
  const canVerify = source === "javlibrary" && !verified;
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <h3 className="mr-auto text-base font-semibold">任务 #{job.id}</h3>
        {canVerify && (
          <Button size="sm" disabled={scraping} onClick={onVerify}>
            去验证
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          disabled={canVerify || scraping || !remainder.length}
          onClick={() => onBatch(remainder)}
        >
          继续未处理 · {remainder.length}
        </Button>
        <Button
          size="sm"
          disabled={canVerify || scraping || !failed.length}
          onClick={() => onBatch(failed)}
        >
          <RotateCw data-icon="inline-start" strokeWidth={1.5} aria-hidden />
          重试异常 · {failed.length}
        </Button>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        继续和重试将使用 {SOURCE_NAMES[source]}，仅补空缺并保留受保护字段。同番号请逐项选择。
      </p>
      {job.error && <p className="text-sm break-all text-destructive">{job.error}</p>}
      <div className="flex items-center justify-between gap-2">
        <ToggleGroup
          type="single"
          size="sm"
          value={showAll ? "all" : "issues"}
          aria-label="显示任务结果"
          onValueChange={(v) => {
            if (v) {
              setMode(v);
              setLimit(80);
            }
          }}
        >
          <ToggleGroupItem value="issues" disabled={!hasIssues}>
            需处理
          </ToggleGroupItem>
          <ToggleGroupItem value="all">全部</ToggleGroupItem>
        </ToggleGroup>
        <Input
          className="h-8 max-w-44"
          value={text}
          placeholder="查找番号"
          aria-label="查找任务番号"
          onChange={(e) => {
            setText(e.target.value);
            setLimit(80);
          }}
        />
      </div>
      <div className="min-h-0 flex-1 divide-y overflow-y-auto pr-1" key={text + mode}>
        {!visible.length && <Blank title={rows.length ? "没有匹配的记录" : "影片记录已移除"} />}
        {visible.slice(0, limit).map((item) => (
          <div key={item.movie_id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate font-medium" title={item.code}>
                  {item.code}
                </span>
                <Badge
                  variant="outline"
                  className={cn(
                    "shrink-0",
                    item.status === "ambiguous" && "text-primary",
                    ["failed", "blocked"].includes(item.status) && "text-destructive",
                  )}
                >
                  {ITEM_STATES[item.status]}
                </Badge>
              </div>
              {item.sample_path && (
                <p className="mt-1 text-xs leading-relaxed break-all select-text">
                  {item.sample_path}
                </p>
              )}
              {item.message && (
                <p className="mt-1 text-xs leading-relaxed break-all text-muted-foreground select-text">
                  {item.message}
                </p>
              )}
              {!item.available && (
                <p className="mt-1 text-xs text-muted-foreground">影片已变更或不在当前库中</p>
              )}
            </div>
            {item.status !== "success" && item.available && (
              <Button
                variant="secondary"
                size="sm"
                disabled={scraping}
                onClick={() => onSingle(item)}
              >
                {item.status === "ambiguous"
                  ? "选择作品"
                  : item.status === "pending"
                    ? "单独刮削"
                    : "重试"}
              </Button>
            )}
          </div>
        ))}
        {limit < visible.length && (
          <Button variant="ghost" onClick={() => setLimit((n) => n + 80)}>
            显示更多结果
          </Button>
        )}
      </div>
    </div>
  );
}
export function JobsPanel(props: JobActions) {
  const { libraryId, scraping, onStop } = props;
  const [pages, setPages] = useState<number[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const before = pages[pages.length - 1] ?? null;
  const history = useResource(libraryId + ":" + before + ":" + scraping, () =>
    api.scrapeHistory(libraryId, before),
  );
  const { reload } = history;
  useEffect(() => {
    if (!scraping) return;
    const timer = window.setInterval(() => void reload(), 3000);
    return () => clearInterval(timer);
  }, [scraping, reload]);
  const jobs = history.data ?? [];
  const job = jobs.find((j) => j.id === selected) ?? jobs[0];
  if (history.error) return <ReadError message={history.error} retry={history.reload} />;
  if (!history.data) return <Reading label="正在读取刮削任务" />;
  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,0.74fr)_minmax(0,1.26fr)]">
      <div className="flex min-h-0 flex-col gap-3 border-r py-4 pr-4">
        <div className="flex items-center gap-1">
          <h3 className="mr-auto font-semibold">刮削记录</h3>
          {scraping && (
            <Button size="xs" variant="outline" onClick={onStop}>
              <Square data-icon="inline-start" strokeWidth={1.5} aria-hidden />
              停止
            </Button>
          )}
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="刷新任务"
            disabled={history.loading}
            onClick={() => void history.reload()}
          >
            <RefreshCw aria-hidden strokeWidth={1.5} />
          </Button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-1">
          {jobs.map((row) => (
            <Button
              key={row.id}
              className={cn(
                "h-auto min-w-0 flex-col items-stretch gap-1.5 px-3 py-3 text-left",
                row.id === job?.id && "bg-brand-soft hover:bg-brand-soft",
              )}
              aria-pressed={job?.id === row.id}
              variant="ghost"
              onClick={() => setSelected(row.id)}
            >
              <span className="flex items-center justify-between gap-2">
                {SOURCE_NAMES[row.source] ?? "旧来源"} · #{row.id}
                <span className="text-xs font-normal tabular-nums text-muted-foreground">
                  {taskTime(row.created_at)}
                </span>
              </span>
              <span className="flex items-center gap-2 text-xs font-normal tabular-nums">
                {JOB_STATES[row.status]} · {row.done}/{row.total}
                <span className="ml-auto text-muted-foreground">{row.force ? "覆盖" : "补全"}</span>
                {!!(row.failed + row.warnings) && (
                  <span className="text-destructive">异常 {row.failed + row.warnings}</span>
                )}
              </span>
            </Button>
          ))}
          {!jobs.length && <Blank title="没有更多记录" />}
        </div>
        {(pages.length > 0 || jobs.length === 50) && (
          <div className="flex justify-between">
            <Button
              disabled={!pages.length}
              variant="ghost"
              size="sm"
              onClick={() => {
                setSelected(null);
                setPages(pages.slice(0, -1));
              }}
            >
              <ArrowLeft strokeWidth={1.5} aria-hidden />
              较新
            </Button>
            <Button
              disabled={jobs.length < 50}
              variant="ghost"
              size="sm"
              onClick={() => {
                setSelected(null);
                setPages([...pages, jobs[jobs.length - 1].id]);
              }}
            >
              较早
              <ArrowRight strokeWidth={1.5} aria-hidden />
            </Button>
          </div>
        )}
      </div>
      <div className="min-h-0 overflow-y-auto py-4 pr-1 pl-5">
        {job ? (
          <Results key={job.id} {...props} job={job} />
        ) : (
          <Blank title="暂无刮削任务">
            从工具栏或影片详情中开始刮削后，可在这里继续未完成的任务。
          </Blank>
        )}
      </div>
    </div>
  );
}
