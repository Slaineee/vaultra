import { useEffect, useState, type Ref, type RefObject } from "react";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import { AppTitleBar } from "./app-title-bar";
import {
  Archive,
  ArrowDownWideNarrow,
  CheckSquare2,
  ChevronDown,
  Ellipsis,
  Files,
  FolderSearch,
  ImageDown,
  LayoutGrid,
  List,
  ListFilter,
  MonitorCog,
  PencilLine,
  Plus,
  RectangleHorizontal,
  RectangleVertical,
  ScanLine,
  SlidersHorizontal,
  Sparkles,
  Square,
  TextCursorInput,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Material } from "@/components/ui/Material";
import { ColumnSlider, Segments } from "@/components/ui/LensControls";
import { Progress } from "@/components/ui/progress";
import { useAppearance } from "@/hooks/use-motion-mode";
import { COVER_MODES, COVER_MODE_ORDER } from "@/lib/covers";
import { formatCount } from "@/lib/format";
import type { CoverLayout } from "@/hooks/use-cover-layout";
import type {
  Library,
  ManagementTab,
  ScanProgress,
  ScrapeProgress,
  UiSettings,
  MovieSummary,
} from "@/lib/types";
import { filterSize, type AdvancedFilter, type GroupFilter } from "@/lib/filters";
import { EntityPageHeading, RelatedEntities } from "./EntityPage";
import { FilterChips } from "./FilterChips";
import { LibrarySearch } from "./LibrarySearch";

type LibraryHeaderProps = {
  ref: Ref<HTMLElement>;
  scrollRef: RefObject<HTMLDivElement | null>;
  searchRef: RefObject<HTMLInputElement | null>;
  library: Library;
  movieCount: number | null;
  totalCount: number | null;
  query: string;
  group: GroupFilter;
  filter: AdvancedFilter;
  libraryMovies: MovieSummary[];
  onManage: (tab: ManagementTab) => void;
  onRename: () => void;
  onDelete: () => void;
  onFilter: () => void;
  onFilterChange: (filter: AdvancedFilter) => void;
  onReset: () => void;
  processing: boolean;
  backingUp: boolean;
  searching: boolean;
  settings: UiSettings;
  progress: ScanProgress | null;
  scrapeProgress: ScrapeProgress | null;
  scrapeBusy: boolean;
  pendingScrapeCount: number;
  selectionMode: boolean;
  layout: CoverLayout;
  onScrapeMissing: () => void;
  onScrapeAll: () => void;
  onCancelScrape: () => void;
  onToggleSelectionMode: () => void;
  onQueryChange: (value: string) => void;
  onGroupChange: (value: GroupFilter) => void;
  onSettingsChange: <K extends keyof UiSettings>(key: K, value: UiSettings[K]) => void;
  onColumnPreview: (columns: number | null) => void;
  onScan: () => void;
  onPickFiles: () => void;
  onManualPath: () => void;
};

const views = [
  { value: "grid", label: <LayoutGrid aria-hidden />, "aria-label": "网格视图" },
  { value: "list", label: <List aria-hidden />, "aria-label": "列表视图" },
];
const sorts = { added: "添加时间", code: "番号", title: "标题" };

function ToolbarMaterial({ scrollRef }: Pick<LibraryHeaderProps, "scrollRef">) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const host = scrollRef.current;
    if (!host) return;
    let previous: boolean | undefined;
    const check = () => {
      const next = host.scrollTop > 6;
      if (next !== previous) setScrolled(next);
      previous = next;
    };
    check();
    host.addEventListener("scroll", check, { passive: true });
    return () => host.removeEventListener("scroll", check);
  }, [scrollRef]);
  return (
    <div className="toolbar-surface" data-scrolled={scrolled} aria-hidden>
      <Material toolbar />
    </div>
  );
}

function LibraryActions({
  library,
  processing,
  progress,
  scrapeBusy,
  totalCount,
  onScan,
  onPickFiles,
  onManualPath,
  onScrapeAll,
  onScrapeMissing,
  pendingScrapeCount,
  onManage,
  onRename,
  onDelete,
}: LibraryHeaderProps) {
  const scanning = progress !== null && !["complete", "partial"].includes(progress.phase);
  const locked = scrapeBusy || processing;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="add-trigger"
          aria-label="添加"
          data-glass-fill=""
          disabled={processing || scanning}
        >
          <Plus aria-hidden />
          添加
          <ChevronDown aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onSelect={onScan}>
            <ScanLine aria-hidden />
            扫描文件夹
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onPickFiles}>
            <Files aria-hidden />
            选择视频文件…
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onManualPath}>
            <TextCursorInput aria-hidden />
            手动输入路径…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenuTrigger className="w-10 !px-0" aria-label="更多操作" title="更多操作">
          <Ellipsis aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60" collisionPadding={8}>
          <DropdownMenuGroup>
            <DropdownMenuLabel>刮削</DropdownMenuLabel>
            <DropdownMenuItem disabled={locked || !pendingScrapeCount} onSelect={onScrapeMissing}>
              <Sparkles aria-hidden />
              刮削缺失元数据（{pendingScrapeCount}）
            </DropdownMenuItem>
            <DropdownMenuItem disabled={locked || !totalCount} onSelect={onScrapeAll}>
              <ImageDown aria-hidden />
              全部重新刮削（覆盖）
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel className="truncate" title={library.path}>
              {library.name}
            </DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => onManage("pending")}>
              <SlidersHorizontal aria-hidden />
              资料库管理
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onManage("rules")}>
              <FolderSearch aria-hidden />
              扫描规则
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onManage("storage")}>
              <Archive aria-hidden />
              迁移与备份
            </DropdownMenuItem>
            <DropdownMenuItem disabled={locked} onSelect={onRename}>
              <PencilLine aria-hidden />
              重命名影片库
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" disabled={locked} onSelect={onDelete}>
              <Trash2 aria-hidden />
              删除影片库
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function ToolButton({
  name,
  icon,
  children,
  active,
  disabled,
  onClick,
}: {
  name: string;
  icon: React.ReactNode;
  children?: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const { material, reduced } = useAppearance();
  const common = { "aria-label": name, title: name, "aria-pressed": active, disabled, onClick };
  if (material === "liquid" && !reduced) {
    return (
      <GlassButton
        {...common}
        icon={icon}
        iconPosition="start"
        material="tinted"
        className={
          children
            ? "tool-action bg-surface-raised text-primary"
            : "tool-action w-10 !px-0 bg-surface-raised text-primary"
        }
      >
        {children}
      </GlassButton>
    );
  }
  return (
    <Button
      {...common}
      className="tool-action"
      size={children ? "lg" : "icon-lg"}
      variant="secondary"
    >
      {icon}
      {children}
    </Button>
  );
}

function ViewControls({
  settings,
  layout,
  onSettingsChange,
  onColumnPreview,
  onToggleSelectionMode,
  selectionMode,
  totalCount,
}: LibraryHeaderProps) {
  const mode = settings.cover_mode;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="sort-trigger"
          aria-label="排序"
          title={"排序 · " + sorts[settings.sort_key]}
        >
          <ArrowDownWideNarrow aria-hidden />
          <span className="tool-label">排序</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuRadioGroup
            aria-label="排序方式"
            value={settings.sort_key}
            onValueChange={(value) => onSettingsChange("sort_key", value as UiSettings["sort_key"])}
          >
            {Object.entries(sorts).map(([value, label]) => (
              <DropdownMenuRadioItem key={value} value={value}>
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="w-10 !px-0"
          aria-label="视图设置"
          title={"视图设置 · " + COVER_MODES[mode].label}
        >
          <MonitorCog aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuGroup>
            <DropdownMenuLabel>封面比例</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={mode}
              onValueChange={(value) =>
                onSettingsChange("cover_mode", value as UiSettings["cover_mode"])
              }
            >
              {COVER_MODE_ORDER.map((kind) => (
                <DropdownMenuRadioItem key={kind} value={kind}>
                  {kind === "portrait" ? (
                    <RectangleVertical aria-hidden />
                  ) : (
                    <RectangleHorizontal aria-hidden />
                  )}
                  {COVER_MODES[kind].label}封面
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {settings.view_mode === "grid" && (
        <ColumnSlider
          key={mode}
          min={layout.minColumns}
          max={layout.maxColumns}
          value={layout.effectiveColumns}
          onPreview={onColumnPreview}
          onCommit={(next) =>
            onSettingsChange(
              mode === "portrait" ? "cover_columns_portrait" : "cover_columns_landscape",
              next,
            )
          }
        />
      )}
      <Segments
        className="view-toggle"
        label="视图"
        options={views}
        value={settings.view_mode}
        onChange={(value) => onSettingsChange("view_mode", value as UiSettings["view_mode"])}
      />
      <span className="tool-divider" />
      <ToolButton
        name="批量选择"
        icon={<CheckSquare2 aria-hidden />}
        active={selectionMode}
        disabled={!totalCount && !selectionMode}
        onClick={onToggleSelectionMode}
      />
    </>
  );
}

function TaskProgress({
  progress,
  scrapeProgress,
  scrapeBusy,
  backingUp,
  onCancelScrape,
}: LibraryHeaderProps) {
  if (!progress && !scrapeProgress && !scrapeBusy) return null;
  const percent = ({ current, total }: ScanProgress) =>
    total > 0 ? Math.min(100, Math.round((current * 100) / total)) : 0;
  return (
    <div className="task-rail">
      {progress && (
        <>
          <span className="truncate">
            {progress.message || (progress.phase === "importing" ? "正在导入" : "正在扫描")}
          </span>
          <Progress
            className="h-1 flex-1"
            aria-label="扫描进度"
            max={100}
            value={percent(progress)}
          />
          {progress.total > 0 && (
            <span>
              {progress.current}/{progress.total}
            </span>
          )}
        </>
      )}
      {scrapeProgress ? (
        <>
          <span className="truncate">
            {scrapeProgress.phase === "finished"
              ? "刮削完成"
              : scrapeProgress.message
                ? scrapeProgress.code + " " + scrapeProgress.message
                : "正在刮削 " + scrapeProgress.code}
          </span>
          <Progress
            className="h-1 flex-1"
            aria-label="刮削进度"
            max={100}
            value={percent(scrapeProgress)}
          />
          <span>
            {scrapeProgress.current}/{scrapeProgress.total}
          </span>
        </>
      ) : (
        scrapeBusy && <span>{backingUp ? "正在备份…" : "正在准备刮削…"}</span>
      )}
      {scrapeBusy && !backingUp && (
        <Button size="xs" variant="outline" onClick={onCancelScrape}>
          <Square aria-hidden />
          停止
        </Button>
      )}
    </div>
  );
}

export function LibraryHeader(props: LibraryHeaderProps) {
  const {
    ref,
    library,
    movieCount,
    totalCount,
    query,
    group,
    filter,
    libraryMovies,
    onQueryChange,
    onGroupChange,
    onReset,
    onFilter,
    onFilterChange,
    searching,
    searchRef,
    scrollRef,
  } = props;
  const entity =
    group.kind !== "all" && group.value ? { kind: group.kind, value: group.value } : null;
  const filterCount = filterSize(filter);
  const scope = query.trim()
    ? "搜索结果"
    : filterCount
      ? "筛选结果"
      : entity
        ? "相关影片"
        : "全部影片";

  return (
    <header ref={ref} className="shell-toolbar @container">
      <ToolbarMaterial scrollRef={scrollRef} />
      <AppTitleBar>
        {entity ? (
          <EntityPageHeading
            entity={entity}
            library={library}
            movies={libraryMovies}
            onChange={onGroupChange}
          />
        ) : (
          <div
            className="library-heading"
            data-tauri-drag-region
            title={library.name + " · " + library.path}
          >
            <h1>{library.name}</h1>
            {totalCount !== null && <span>{formatCount(totalCount)} 部</span>}
          </div>
        )}
        <LibrarySearch inputRef={searchRef} query={query} onChange={onQueryChange} />
        <div className="library-actions" data-tauri-drag-region>
          <LibraryActions {...props} />
        </div>
      </AppTitleBar>
      <div className="tool-row browse-row">
        <div className="scope-label">
          <h2>{scope}</h2>
          {(scope !== "全部影片" || movieCount !== totalCount) && (
            <span aria-live="polite">
              {searching || movieCount === null ? "查询中…" : formatCount(movieCount) + " 部"}
            </span>
          )}
        </div>
        <FilterChips filter={filter} onChange={onFilterChange} onOpen={onFilter} />
        <div className="browse-tools">
          {(filterCount > 0 || query) && (
            <ToolButton name="清除筛选" icon={<X aria-hidden />} onClick={onReset} />
          )}
          <ToolButton name="组合筛选" icon={<ListFilter aria-hidden />} onClick={onFilter}>
            <span className="tool-label">筛选</span>
            {filterCount > 0 ? <span>{filterCount}</span> : null}
          </ToolButton>
          <ViewControls {...props} />
        </div>
      </div>
      {entity && (
        <RelatedEntities
          entity={entity}
          library={library}
          movies={libraryMovies}
          onChange={onGroupChange}
        />
      )}
      <TaskProgress {...props} />
    </header>
  );
}
