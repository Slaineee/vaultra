import { forwardRef } from "react";
import {
  ChevronDown,
  FilePlus2,
  FolderSearch,
  ImageDown,
  LayoutGrid,
  Link2,
  ListChecks,
  List,
  Search,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { COVER_MODES, COVER_MODE_ORDER, clampCoverColumns } from "@/lib/covers";
import { formatCount } from "@/lib/format";
import type { CoverLayout } from "@/hooks/use-cover-layout";
import type { Library, ScanProgress, ScrapeProgress, UiSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

export type GroupFilterKind = "all" | "series" | "maker" | "studio" | "actor";

export type GroupFilter = {
  kind: GroupFilterKind;
  value: string | null;
};

type LibraryHeaderProps = {
  library: Library;
  movieCount: number | null;
  totalCount: number | null;
  query: string;
  group: GroupFilter;
  seriesOptions: string[];
  studioOptions: string[];
  makerOptions: string[];
  actorOptions: string[];
  settings: UiSettings;
  progress: ScanProgress | null;
  scrapeProgress: ScrapeProgress | null;
  scrapeBusy: boolean;
  pendingScrapeCount: number;
  selectionMode: boolean;
  selectedCount: number;
  layout: CoverLayout;
  onScrapeMissing: () => void;
  onScrapeAll: () => void;
  /** Stops the batch that is currently running. */
  onCancelScrape: () => void;
  onToggleSelectionMode: () => void;
  onSelectAllVisible: () => void;
  onClearSelection: () => void;
  onScrapeSelected: () => void;
  onDeleteSelected: () => void;
  onQueryChange: (value: string) => void;
  onGroupChange: (value: GroupFilter) => void;
  onSettingsChange: <K extends keyof UiSettings>(key: K, value: UiSettings[K]) => void;
  onColumnPreview: (columns: number | null) => void;
  onScan: () => void;
  onPickFiles: () => void;
  onManualPath: () => void;
};

export const LibraryHeader = forwardRef<HTMLElement, LibraryHeaderProps>(
  function LibraryHeader(
    {
      library,
      movieCount,
      totalCount,
      query,
      group,
      seriesOptions,
      studioOptions,
      makerOptions,
      actorOptions,
      settings,
      progress,
      scrapeProgress,
      scrapeBusy,
      pendingScrapeCount,
      selectionMode,
      selectedCount,
      layout,
      onScrapeMissing,
      onScrapeAll,
      onCancelScrape,
      onToggleSelectionMode,
      onSelectAllVisible,
      onClearSelection,
      onScrapeSelected,
      onDeleteSelected,
      onQueryChange,
      onGroupChange,
      onSettingsChange,
      onColumnPreview,
      onScan,
      onPickFiles,
      onManualPath,
    },
    ref,
  ) {
    const mode = settings.cover_mode;
    const storedColumns = clampCoverColumns(
      mode === "portrait"
        ? settings.cover_columns_portrait
        : settings.cover_columns_landscape,
    );
    const columnsKey =
      mode === "portrait" ? "cover_columns_portrait" : "cover_columns_landscape";
    const scanFinished =
      progress?.phase === "complete" || progress?.phase === "partial";
    const scanning = progress !== null && !scanFinished;
    const percent =
      progress && progress.total > 0
        ? Math.round((progress.current / progress.total) * 100)
        : 0;

    const filters: Array<{ kind: Exclude<GroupFilterKind, "all">; label: string; options: string[] }> = [
      { kind: "series", label: "系列", options: seriesOptions },
      { kind: "maker", label: "制作商", options: makerOptions },
      { kind: "studio", label: "发行商", options: studioOptions },
      { kind: "actor", label: "演员", options: actorOptions },
    ];

    return (
      <header
        ref={ref}
        className="shell-toolbar absolute inset-x-0 top-0 z-20 shadow-[0_12px_32px_rgb(0_0_0_/_20%)]"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-6 pt-4 pb-3">
          <div className="min-w-[180px] flex-1 basis-[260px]">
            <h1 className="font-display truncate text-[20px] leading-tight font-semibold tracking-[-0.02em]">
              {library.name}
            </h1>
            <p className="mt-1 truncate text-[12px] text-muted-foreground/90">
              {library.path}
            </p>
          </div>

          <div className="flex min-w-0 flex-1 basis-[620px] flex-wrap items-center justify-end gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                aria-label="搜索番号或标题"
                className="h-8 w-[200px] pr-8 pl-8 xl:w-[260px]"
                placeholder="搜索番号或标题"
                value={query}
                onChange={(event) => onQueryChange(event.currentTarget.value)}
              />
              {query ? (
                <Button
                  aria-label="清空搜索"
                  className="absolute top-1/2 right-1 -translate-y-1/2"
                  size="icon-xs"
                  variant="ghost"
                  onClick={() => onQueryChange("")}
                >
                  <X className="size-3.5" aria-hidden />
                </Button>
              ) : null}
            </div>

            <Button disabled={scanning} size="sm" onClick={onScan}>
              <FolderSearch className="size-4" aria-hidden />
              {scanning ? "扫描中…" : "扫描文件夹"}
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="secondary">
                  <FilePlus2 className="size-4" aria-hidden />
                  添加视频
                  <ChevronDown className="size-3.5 opacity-60" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem onSelect={onPickFiles}>
                  <FilePlus2 className="size-4" aria-hidden />
                  选择视频文件…
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onManualPath}>
                  <Link2 className="size-4" aria-hidden />
                  手动输入路径…
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button disabled={scrapeBusy} size="sm" variant="secondary">
                  <Sparkles className="size-4" aria-hidden />
                  {scrapeBusy ? "刮削中…" : "刮削"}
                  <ChevronDown className="size-3.5 opacity-60" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuItem
                  disabled={pendingScrapeCount === 0}
                  onSelect={onScrapeMissing}
                >
                  <Sparkles className="size-4" aria-hidden />
                  刮削缺失元数据（{pendingScrapeCount}）
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onScrapeAll}>
                  <ImageDown className="size-4" aria-hidden />
                  全部重新刮削（覆盖）
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/*
              A batch can run for thousands of movies, so the run has to be
              stoppable from the toolbar instead of by closing the window.
            */}
            {scrapeBusy ? (
              <Button size="sm" variant="outline" onClick={onCancelScrape}>
                <Square className="size-3.5" strokeWidth={1.5} aria-hidden />
                停止
              </Button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border/55 px-6 py-2.5">
          <ToggleGroup
            aria-label="封面比例"
            className="rounded-md border border-border p-0.5"
            size="sm"
            spacing={0}
            type="single"
            value={mode}
            onValueChange={(value) => {
              if (value) {
                onSettingsChange("cover_mode", value as UiSettings["cover_mode"]);
              }
            }}
          >
            {COVER_MODE_ORDER.map((option) => (
              <ToggleGroupItem key={option} value={option}>
                {COVER_MODES[option].label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <div className="flex items-center gap-2">
            <Slider
              aria-label="每行封面数量"
              className="w-20 xl:w-28"
              max={layout.maxColumns}
              min={layout.minColumns}
              step={1}
              value={[layout.effectiveColumns]}
              onValueChange={([value]) => onColumnPreview(value ?? storedColumns)}
              onValueCommit={([value]) => {
                if (value !== undefined) {
                  onSettingsChange(columnsKey, value);
                }
                onColumnPreview(null);
              }}
            />
            <span className="w-[68px] text-[11px] whitespace-nowrap tabular-nums text-muted-foreground">
              每行 {layout.effectiveColumns} 列
            </span>
          </div>

          <Separator className="h-5" orientation="vertical" />

          <ToggleGroup
            aria-label="视图"
            className="rounded-md border border-border p-0.5"
            size="sm"
            spacing={0}
            type="single"
            value={settings.view_mode}
            onValueChange={(value) => {
              if (value) {
                onSettingsChange("view_mode", value as UiSettings["view_mode"]);
              }
            }}
          >
            <ToggleGroupItem aria-label="网格视图" value="grid">
              <LayoutGrid className="size-4" aria-hidden />
            </ToggleGroupItem>
            <ToggleGroupItem aria-label="列表视图" value="list">
              <List className="size-4" aria-hidden />
            </ToggleGroupItem>
          </ToggleGroup>

          <Select
            value={settings.sort_key}
            onValueChange={(value) =>
              onSettingsChange("sort_key", value as UiSettings["sort_key"])
            }
          >
            <SelectTrigger aria-label="排序" className="h-8 w-[124px]" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="added">添加时间</SelectItem>
              <SelectItem value="code">番号</SelectItem>
              <SelectItem value="title">标题</SelectItem>
            </SelectContent>
          </Select>

          <Separator className="h-5" orientation="vertical" />

          <div className="flex min-w-0 items-center gap-1">
            <Button
              className={cn(group.kind === "all" && "bg-accent")}
              size="xs"
              variant="ghost"
              onClick={() => onGroupChange({ kind: "all", value: null })}
            >
              全部
            </Button>
            {filters.map(({ kind, label, options }) => {
              const active = group.kind === kind;
              return (
                <DropdownMenu key={kind}>
                  <DropdownMenuTrigger asChild>
                    <Button
                      className={cn("max-w-[150px]", active && "bg-accent")}
                      size="xs"
                      variant="ghost"
                    >
                      {active && group.value ? (
                        <span className="truncate">{group.value}</span>
                      ) : (
                        label
                      )}
                      <ChevronDown className="size-3 shrink-0 opacity-60" aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    className="max-h-72 w-56 overflow-y-auto"
                  >
                    <DropdownMenuLabel>{label}</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {options.length === 0 ? (
                      <DropdownMenuItem disabled>
                        还没有{label}信息，可在影片详情里编辑
                      </DropdownMenuItem>
                    ) : (
                      options.map((option) => (
                        <DropdownMenuItem
                          key={option}
                          onSelect={() => onGroupChange({ kind, value: option })}
                        >
                          <span className="truncate">{option}</span>
                        </DropdownMenuItem>
                      ))
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              );
            })}
            {group.kind !== "all" ? (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => onGroupChange({ kind: "all", value: null })}
              >
                清除
              </Button>
            ) : null}
          </div>

          <span className="ml-auto text-[11px] tabular-nums text-muted-foreground">
            {movieCount === null || totalCount === null ? (
              "正在读取影片…"
            ) : (
              <>
                {formatCount(movieCount)}
                {movieCount !== totalCount ? ` / ${formatCount(totalCount)}` : ""} 部
              </>
            )}
          </span>

          <Button
            className={cn("gap-1.5", selectionMode && "bg-brand-soft ring-1 ring-primary/40")}
            size="xs"
            variant="ghost"
            onClick={onToggleSelectionMode}
          >
            <ListChecks className="size-3.5" aria-hidden />
            {selectionMode ? "退出批量选择" : "批量选择"}
          </Button>
        </div>

        {selectionMode ? (
          <div className="flex animate-in flex-wrap items-center gap-2 border-t border-border/55 bg-brand-soft/55 px-6 py-2.5 fade-in-0 slide-in-from-top-1">
            <span className="text-[13px] tabular-nums">
              已选 <span className="font-semibold text-primary">{selectedCount}</span> 部
            </span>
            <Button size="xs" variant="ghost" onClick={onSelectAllVisible}>
              全选当前结果
            </Button>
            <Button
              disabled={selectedCount === 0}
              size="xs"
              variant="ghost"
              onClick={onClearSelection}
            >
              清空选择
            </Button>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Button
                disabled={selectedCount === 0 || scrapeBusy}
                size="sm"
                variant="secondary"
                onClick={onScrapeSelected}
              >
                <Sparkles className="size-4" aria-hidden />
                {scrapeBusy ? "刮削中…" : "刮削信息"}
              </Button>
              <Button
                disabled={selectedCount === 0}
                size="sm"
                variant="destructive"
                onClick={onDeleteSelected}
              >
                <Trash2 className="size-4" aria-hidden />
                删除
              </Button>
            </div>
          </div>
        ) : null}

        {progress ? (
          <div className="flex items-center gap-3 border-t border-border/35 px-6 py-3">
            <Progress className="h-1.5 flex-1" value={percent} />
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
              {progress.message ||
                (progress.phase === "importing"
                  ? "正在导入"
                  : "正在扫描")}
              {progress.total > 0 ? ` ${progress.current}/${progress.total}` : ""}
            </span>
          </div>
        ) : null}

        {scrapeProgress ? (
          <div className="flex items-center gap-3 border-t border-border/35 px-6 py-3">
            <Progress
              className="h-1.5 flex-1"
              value={
                scrapeProgress.total > 0
                  ? Math.round((scrapeProgress.current / scrapeProgress.total) * 100)
                  : 0
              }
            />
            <span className="min-w-0 truncate text-xs text-muted-foreground">
              {scrapeProgress.phase === "finished"
                ? "刮削完成"
                : scrapeProgress.message
                  ? `${scrapeProgress.code} ${scrapeProgress.message}`
                  : `正在刮削 ${scrapeProgress.code}`}
            </span>
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
              {scrapeProgress.current}/{scrapeProgress.total}
            </span>
          </div>
        ) : null}
      </header>
    );
  },
);
