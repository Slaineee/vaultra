import { forwardRef } from "react";
import {
  BarChart3,
  ChevronDown,
  FilePlus2,
  FolderSearch,
  ImageDown,
  LayoutGrid,
  Link2,
  List,
  Sparkles,
  Search,
  Settings2,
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  COVER_MODES,
  COVER_MODE_ORDER,
  COVER_SIZE_LABELS,
  clampCoverSize,
} from "@/lib/covers";
import { formatCount } from "@/lib/format";
import type { Library, ScanProgress, UiSettings } from "@/lib/types";
import type { ScrapeProgress } from "@/lib/types";
import { cn } from "@/lib/utils";

export type GroupFilter = {
  kind: "all" | "series" | "studio";
  value: string | null;
};

type LibraryHeaderProps = {
  library: Library;
  movieCount: number;
  totalCount: number;
  query: string;
  group: GroupFilter;
  seriesOptions: string[];
  studioOptions: string[];
  settings: UiSettings;
  progress: ScanProgress | null;
  scrapeProgress: ScrapeProgress | null;
  scrapeBusy: boolean;
  pendingScrapeCount: number;
  onOpenScrapeSettings: () => void;
  onScrapeMissing: () => void;
  onScrapeAll: () => void;
  onQueryChange: (value: string) => void;
  onGroupChange: (value: GroupFilter) => void;
  onSettingsChange: <K extends keyof UiSettings>(key: K, value: UiSettings[K]) => void;
  onScan: () => void;
  onPickFiles: () => void;
  onManualPath: () => void;
  onGenerateCovers: () => void;
  onOpenStats: () => void;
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
      settings,
      progress,
      scrapeProgress,
      scrapeBusy,
      pendingScrapeCount,
      onOpenScrapeSettings,
      onScrapeMissing,
      onScrapeAll,
      onQueryChange,
      onGroupChange,
      onSettingsChange,
      onScan,
      onPickFiles,
      onManualPath,
      onGenerateCovers,
      onOpenStats,
    },
    ref,
  ) {
    const mode = settings.cover_mode;
    const spec = COVER_MODES[mode];
    const sizeIndex = clampCoverSize(
      mode === "portrait" ? settings.cover_size_portrait : settings.cover_size_landscape,
    );
    const sizeKey = mode === "portrait" ? "cover_size_portrait" : "cover_size_landscape";
    const scanning = progress !== null && progress.phase !== "done";
    const percent =
      progress && progress.total > 0
        ? Math.round((progress.current / progress.total) * 100)
        : 0;

    return (
      <header
        ref={ref}
        className="glass-toolbar absolute inset-x-0 top-0 z-20"
      >
        <div className="flex items-end justify-between gap-4 px-6 pt-4 pb-2.5">
          <div className="min-w-0">
            <h1 className="font-display truncate text-[22px] leading-tight font-semibold tracking-tight xl:text-[26px]">
              {library.name}
            </h1>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {library.path} · {formatCount(totalCount)} 部影片
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                aria-label="搜索番号或标题"
                className="h-9 w-[220px] pr-8 pl-8 xl:w-[280px]"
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

            <Button disabled={scanning} onClick={onScan}>
              <FolderSearch className="size-4" aria-hidden />
              {scanning ? "扫描中…" : "扫描文件夹"}
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary">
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
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onGenerateCovers}>
                  <ImageDown className="size-4" aria-hidden />
                  补齐缺失封面
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button disabled={scrapeBusy} variant="secondary">
                  <Sparkles className="size-4" aria-hidden />
                  {scrapeBusy ? "刮削中…" : "刮削"}
                  <ChevronDown className="size-3.5 opacity-60" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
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
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onOpenScrapeSettings}>
                  <Settings2 className="size-4" aria-hidden />
                  刮削设置…
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  aria-label="资料库统计"
                  size="icon"
                  variant="ghost"
                  onClick={onOpenStats}
                >
                  <BarChart3 className="size-4" aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent>资料库统计</TooltipContent>
            </Tooltip>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-6 pb-2.5">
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
            <span className="hidden text-xs text-muted-foreground xl:inline">
              封面尺寸
            </span>
            <Slider
              aria-label="封面尺寸"
              className="w-20 xl:w-28"
              max={COVER_SIZE_LABELS.length - 1}
              min={0}
              step={1}
              value={[sizeIndex]}
              onValueChange={([value]) => onSettingsChange(sizeKey, value ?? 0)}
            />
            <span className="hidden w-[76px] text-xs whitespace-nowrap tabular-nums text-muted-foreground sm:block">
              {COVER_SIZE_LABELS[sizeIndex]} · {spec.presets[sizeIndex]}px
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
            <SelectTrigger aria-label="排序" className="h-8 w-[132px]" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="added">添加时间</SelectItem>
              <SelectItem value="code">番号</SelectItem>
              <SelectItem value="title">标题</SelectItem>
            </SelectContent>
          </Select>

          <Separator className="h-5" orientation="vertical" />

          <div className="flex items-center gap-1">
            <Button
              className={cn(group.kind === "all" && "bg-accent")}
              size="xs"
              variant="ghost"
              onClick={() => onGroupChange({ kind: "all", value: null })}
            >
              全部
            </Button>
            {(["series", "studio"] as const).map((kind) => {
              const label = kind === "series" ? "系列" : "发行商";
              const options = kind === "series" ? seriesOptions : studioOptions;
              const active = group.kind === kind;
              return (
                <DropdownMenu key={kind}>
                  <DropdownMenuTrigger asChild>
                    <Button size="xs" variant="ghost" className={cn(active && "bg-accent")}>
                      {active && group.value ? (
                        <span className="max-w-[92px] truncate">{group.value}</span>
                      ) : (
                        label
                      )}
                      <ChevronDown className="size-3 opacity-60" aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="max-h-72 w-52 overflow-y-auto">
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

          <span className="ml-auto text-xs tabular-nums text-muted-foreground">
            {formatCount(movieCount)}
            {movieCount !== totalCount ? ` / ${formatCount(totalCount)}` : ""} 部
          </span>
        </div>

        {progress ? (
          <div className="flex items-center gap-3 px-6 pb-3">
            <Progress className="h-1.5 flex-1" value={percent} />
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
              {progress.phase === "done"
                ? "扫描完成"
                : progress.phase === "importing"
                  ? "正在导入"
                  : "正在扫描"}
              {progress.total > 0 ? ` ${progress.current}/${progress.total}` : ""}
            </span>
          </div>
        ) : null}

        {scrapeProgress ? (
          <div className="flex items-center gap-3 px-6 pb-3">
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
