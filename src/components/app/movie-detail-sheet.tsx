import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence } from "motion/react";
import {
  ChevronDown,
  Clock,
  CalendarDays,
  Ellipsis,
  Film,
  FolderOpen,
  Image,
  Pencil,
  Play,
  Sparkles,
  Trash2,
  X,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { GlassButton } from "@/components/liquid-glass";
import { openDialog } from "@/lib/overlays";
import { useAppearance } from "@/hooks/use-motion-mode";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DetailPoster } from "./DetailPoster";
import { coverPathFor } from "@/lib/covers";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { CoverSlot } from "@/components/app/cover-slot";
import { formatDate, formatDuration } from "@/lib/format";
import type {
  CoverKind,
  MovieDetail,
  MovieFile,
  MovieMetaInput,
  MovieSummary,
  MovieActions,
} from "@/lib/types";

import { ProtectionDialog } from "./ProtectionDialog";
import { VersionList } from "./VersionList";
import { ConfirmAction } from "./ActionFeedback";
import { GROUP_LABELS, FACETS, type Entity } from "@/lib/filters";
import { taskTime } from "@/lib/jobs";
type MovieDetailSheetProps = {
  summary: MovieSummary | null;
  actions: MovieActions;
  mode: CoverKind;
  ambient: boolean;
  libraryId: number;
  refresh: () => Promise<void>;
  onNavigate: (entity: Entity) => void;
  open: boolean;
  busyAction: string | null;
  detail: MovieDetail | null;
  files: MovieFile[];
  loading: boolean;

  /** One-shot request to open directly in edit mode (context menu → 修改信息). */
  startEditing: boolean;
  onStartEditingConsumed: () => void;
  onOpenChange: (open: boolean) => void;
  onPlay: (detail: MovieDetail) => void;
  onPlayFile: (file: MovieFile) => void;
  onSaveMeta: (input: Omit<MovieMetaInput, "movie_id">) => Promise<boolean>;
  onUploadCover: (kind: CoverKind) => void;
  onClearCover: (kind: CoverKind) => void;
  onScrape: (detail: MovieDetail, force: boolean) => void;
};

type MetaForm = {
  title: string;
  code: string;
  actors: string;
  director: string;
  maker: string;
  studio: string;
  series: string;
  category: string;
  releaseDate: string;
  durationMinutes: string;
  description: string;
};

function formFrom(detail: MovieDetail): MetaForm {
  return {
    title: detail.title ?? "",
    code: detail.code,
    actors: detail.actors ?? "",
    director: detail.director ?? "",
    maker: detail.maker ?? "",
    studio: detail.studio ?? "",
    series: detail.series ?? "",
    category: detail.category ?? "",
    releaseDate: detail.release_date ?? "",
    durationMinutes:
      detail.duration && detail.duration > 0 ? String(Math.round(detail.duration / 60)) : "",
    description: detail.description ?? "",
  };
}

/**
 * Rows follow the order the detail panel presents metadata in; empty values
 * are dropped instead of showing a wall of "未填写".
 */
function detailRows(detail: MovieDetail): Array<[string, string]> {
  const rows: Array<[string, string | null]> = [
    ["演员", detail.actors],
    ["导演", detail.director],
    ["制作商", detail.maker],
    ["发行商", detail.studio],
    ["系列", detail.series],
    ["类别", detail.category],
  ];
  return rows.filter((row): row is [string, string] => Boolean(row[1]?.trim()));
}

function MetadataValue({
  label,
  value,
  onNavigate,
}: {
  label: string;
  value: string;
  onNavigate: (entity: Entity) => void;
}) {
  const kind = FACETS.find((k) => GROUP_LABELS[k] === label);
  if (!kind) return value;
  const entries =
    kind === "actor" || kind === "category"
      ? value
          .split(/[,，、]/)
          .map((v) => v.trim())
          .filter(Boolean)
      : [value];
  return (
    <div className="entity-links">
      {Array.from(new Set(entries)).map((name) => (
        <button key={name} type="button" onClick={() => onNavigate({ kind, value: name })}>
          {name}
        </button>
      ))}
    </div>
  );
}

/** Keep the primary actions in reach even with a very long mixed-script title. */
function FilmTitle({ title }: { title: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  // A multi-line title can still be readable after its first line has left.
  // Observe the entire heading so reflow and resizing also update the bar.
  useLayoutEffect(() => {
    const node = heading.current;
    const scroll = node?.closest(".detail-scroll");
    if (!node || !scroll) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        scroll.toggleAttribute("data-scrolled", !entry.isIntersecting);
      },
      { root: scroll },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      scroll.removeAttribute("data-scrolled");
    };
  }, []);
  useLayoutEffect(() => {
    const node = heading.current;
    if (!node || expanded) return;
    const measure = () => setClipped(node.scrollHeight > node.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [title, expanded]);
  return (
    <>
      <SheetTitle ref={heading} title={title} data-expanded={expanded}>
        {title}
      </SheetTitle>
      {(clipped || expanded) && (
        <button
          className="expand-title"
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "收起片名" : "展开片名"} <ChevronDown size={14} aria-hidden />
        </button>
      )}
    </>
  );
}

function DetailAction({
  icon,
  children,
  primary = false,
  disabled,
  onClick,
}: {
  icon: ReactNode;
  children: string;
  primary?: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const { material } = useAppearance();
  return material === "liquid" ? (
    <GlassButton
      size="md"
      icon={icon}
      aria-label={children}
      title={children}
      material="tinted"
      className={
        primary
          ? "w-10 !px-0 bg-primary text-primary-foreground"
          : "w-10 !px-0 bg-selected text-foreground"
      }
      disabled={disabled}
      onClick={onClick}
    />
  ) : (
    <Button
      size="lg"
      variant={primary ? "default" : "secondary"}
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
      {children}
    </Button>
  );
}

function DetailMenu({
  summary,
  actions,
  busy,
  open,
  onOpenChange,
}: {
  summary: MovieSummary;
  actions: MovieActions;
  busy: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <DropdownMenu actions open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger aria-label="影片操作" title="影片操作" iconOnly disabled={busy}>
        <Ellipsis aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onSelect={() => actions.revealLocation(summary)}>
          <FolderOpen aria-hidden />
          打开位置
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!summary.cover_portrait}
          onSelect={() => actions.openCover(summary, "portrait")}
        >
          <Image aria-hidden />
          查看竖版封面
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!summary.cover_landscape}
          onSelect={() => actions.openCover(summary, "landscape")}
        >
          <Image aria-hidden />
          查看横版封面
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => actions.remove(summary)}>
          <Trash2 aria-hidden />
          删除影片
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function MovieDetailSheet(props: MovieDetailSheetProps) {
  const { open, onOpenChange } = props;
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  // Radix leaves the dialog mounted for its exit. Hold only that movie's
  // presentation data until close autofocus, never expose it to a new open.
  const last = useRef<Pick<MovieDetailSheetProps, "detail" | "files" | "summary"> | null>(null);
  useLayoutEffect(() => {
    if (open) last.current = { detail: props.detail, files: props.files, summary: props.summary };
    else setMenuOpen(false);
  }, [open, props.detail, props.files, props.summary]);
  const current = open ? props : (last.current ?? props);
  const id = current.detail?.id ?? current.summary?.id;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        ref={panel}
        className="movie-detail"
        onEscapeKeyDown={(event) => {
          // Radix handles Escape during capture, before the nested UI SDK menu.
          if (!menuOpen) return;
          event.preventDefault();
          setMenuOpen(false);
        }}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          const origin = document.querySelector<HTMLElement>(`[data-movie-id="${id}"]`);
          const active = document.activeElement;
          opener.current =
            active instanceof HTMLElement && origin?.contains(active)
              ? active
              : (origin?.querySelector<HTMLElement>("[data-open]") ?? null);
          (panel.current?.querySelector<HTMLInputElement>("#meta-code") ?? panel.current)?.focus({
            preventScroll: true,
          });
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          last.current = null;
          const previous = opener.current;
          opener.current = null;
          if (document.querySelector(openDialog)) return;
          const destination = previous?.isConnected
            ? previous
            : (document.querySelector<HTMLElement>(`[data-open="${id}"]`) ??
              document.querySelector<HTMLElement>(".collection-scroll"));
          destination?.focus({ preventScroll: true });
        }}
      >
        <DetailContents
          key={id}
          {...props}
          detail={current.detail}
          files={current.files}
          summary={current.summary}
          actionMenu={
            current.summary && (
              <DetailMenu
                summary={current.summary}
                actions={props.actions}
                busy={props.busyAction !== null || !current.detail}
                open={open && menuOpen}
                onOpenChange={setMenuOpen}
              />
            )
          }
        />
      </SheetContent>
    </Sheet>
  );
}

function DetailContents({
  libraryId,
  refresh,
  onNavigate,
  open,
  busyAction,
  detail,
  files,
  loading,
  startEditing,
  onStartEditingConsumed,
  onOpenChange,
  onPlay,
  onPlayFile,
  onSaveMeta,
  onUploadCover,
  onClearCover,
  onScrape,
  mode,
  ambient,
  summary,
  actionMenu,
}: MovieDetailSheetProps & { actionMenu: ReactNode }) {
  const [protect, setProtect] = useState(false);
  const [remove, setRemove] = useState<CoverKind | null>(null);
  const [editing, setEditing] = useState(startEditing);
  const [form, setForm] = useState<MetaForm | null>(() =>
    startEditing && detail ? formFrom(detail) : null,
  );
  const [hasEdited, setHasEdited] = useState(startEditing);
  const busy = busyAction !== null;
  const movie = detail ?? summary;
  // Replacing a cover or returning from edit must not replay the opening
  // flight. The reverse flight still uses the latest matching wall image.
  const [initialCover] = useState(() => summary && coverPathFor(summary, mode));
  const rows = detail ? detailRows(detail) : [];

  useEffect(() => {
    if (startEditing && detail && !loading) {
      setForm(formFrom(detail));
      setEditing(true);
      onStartEditingConsumed();
    }
  }, [startEditing, detail, loading, onStartEditingConsumed]);

  if (editing && form && detail)
    return (
      <div className="detail-scroll">
        <SheetHeader className="editor-header">
          <SheetTitle>编辑资料</SheetTitle>
          <SheetDescription>{detail.code} · 手动修改的字段将受刮削保护</SheetDescription>
        </SheetHeader>
        <form
          className="metadata-editor"
          onSubmit={async (event) => {
            event.preventDefault();
            const minutes = Number(form.durationMinutes);
            const saved = await onSaveMeta({
              title: form.title,
              code: form.code,
              description: form.description,
              category: form.category,
              series: form.series,
              studio: form.studio,
              release_date: form.releaseDate,
              duration:
                form.durationMinutes.trim() && Number.isFinite(minutes)
                  ? Math.max(0, Math.round(minutes * 60))
                  : null,
              director: form.director,
              maker: form.maker,
              actors: form.actors,
            });
            if (saved) {
              setEditing(false);
            }
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="meta-code">番号</Label>
              <Input
                id="meta-code"
                autoFocus
                required
                value={form.code}
                onChange={(event) => setForm({ ...form, code: event.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="meta-duration">时长（分钟）</Label>
              <Input
                id="meta-duration"
                inputMode="numeric"
                min="0"
                type="number"
                value={form.durationMinutes}
                onChange={(event) => setForm({ ...form, durationMinutes: event.target.value })}
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="meta-title">标题</Label>
            <Input
              id="meta-title"
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="meta-actors">演员</Label>
            <Input
              id="meta-actors"
              placeholder="用逗号分隔多个演员"
              value={form.actors}
              onChange={(event) => setForm({ ...form, actors: event.target.value })}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="meta-director">导演</Label>
              <Input
                id="meta-director"
                value={form.director}
                onChange={(event) => setForm({ ...form, director: event.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="meta-maker">制作商</Label>
              <Input
                id="meta-maker"
                value={form.maker}
                onChange={(event) => setForm({ ...form, maker: event.target.value })}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="meta-studio">发行商</Label>
              <Input
                id="meta-studio"
                value={form.studio}
                onChange={(event) => setForm({ ...form, studio: event.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="meta-series">系列</Label>
              <Input
                id="meta-series"
                value={form.series}
                onChange={(event) => setForm({ ...form, series: event.target.value })}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="meta-category">类别</Label>
              <Input
                id="meta-category"
                placeholder="用逗号分隔多个类别"
                value={form.category}
                onChange={(event) => setForm({ ...form, category: event.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="meta-release">发行日期</Label>
              <Input
                id="meta-release"
                placeholder="2024-05-01"
                value={form.releaseDate}
                onChange={(event) => setForm({ ...form, releaseDate: event.target.value })}
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="meta-description">简介</Label>
            <Textarea
              id="meta-description"
              rows={4}
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </div>

          <div className="editor-footer">
            <Button disabled={busy} type="submit">
              保存
            </Button>
            <Button
              disabled={busy}
              type="button"
              variant="ghost"
              onClick={() => {
                setEditing(false);
                setForm(formFrom(detail));
              }}
            >
              <X data-icon="inline-start" strokeWidth={1.5} aria-hidden />
              取消
            </Button>
          </div>
        </form>
      </div>
    );

  if (!movie || (editing && !detail))
    return (
      <div className="grid gap-4 p-6">
        <SheetTitle>影片详情</SheetTitle>
        <SheetDescription>{loading ? "读取影片信息…" : "没有可显示的影片。"}</SheetDescription>
        {loading && <Skeleton className="h-44 w-full" />}
      </div>
    );

  const path = coverPathFor(movie, mode);
  return (
    <div className="detail-scroll">
      <div className="compact-heading" aria-hidden>
        <div className="scroll-edge" />
        <div className="compact-title">
          <span>{movie.code}</span> {movie.title}
        </div>
      </div>
      <SheetHeader className="detail-hero">
        <DetailPoster
          key={path ?? movie.id}
          id={movie.id}
          code={movie.code}
          path={path}
          shared={
            (!open || (!hasEdited && path === initialCover)) &&
            !!summary &&
            coverPathFor(summary, mode) === path
          }
          open={open}
          ambient={ambient}
          mode={mode}
        />
        <div className="detail-heading">
          <FilmTitle title={movie.title?.trim() || "未命名影片"} />
          <SheetDescription>
            <span className="detail-code">{movie.code}</span>
            {movie.release_date && (
              <span>
                <CalendarDays aria-hidden />
                {formatDate(movie.release_date)}
              </span>
            )}
            <span>
              <Clock aria-hidden />
              {formatDuration(movie.duration)}
            </span>
            <span>
              <Film aria-hidden />
              {detail ? files.length : summary?.file_count} 个文件
            </span>
          </SheetDescription>
          <div className="detail-actions">
            <DetailAction
              primary
              icon={<Play fill="currentColor" aria-hidden />}
              disabled={busy || !detail}
              onClick={() => detail && onPlay(detail)}
            >
              播放
            </DetailAction>
            <DetailAction
              icon={<Pencil aria-hidden />}
              disabled={busy || !detail}
              onClick={() => {
                if (!detail) return;
                setForm(formFrom(detail));
                setHasEdited(true);
                setEditing(true);
              }}
            >
              编辑资料
            </DetailAction>
            {actionMenu}
          </div>
        </div>
      </SheetHeader>
      <div className="detail-body">
        {!detail ? (
          loading ? (
            <Skeleton className="h-32 w-full" />
          ) : (
            <p role="alert">未能读取影片资料，请关闭后重试。</p>
          )
        ) : (
          <>
            {!!(rows.length || detail.description) && (
              <section>
                <h3>影片资料</h3>
                <dl className="metadata-list">
                  {rows.map(([label, value]) => (
                    <div className="contents" key={label}>
                      <dt>{label}</dt>
                      <dd>
                        <MetadataValue label={label} value={value} onNavigate={onNavigate} />
                      </dd>
                    </div>
                  ))}
                </dl>
                {detail.description && <p className="detail-description">{detail.description}</p>}
              </section>
            )}
            <section className="source-section">
              <div className="detail-section-head">
                <h3>刮削信息</h3>
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => setProtect(true)}>
                  <ShieldCheck aria-hidden />
                  刮削保护 · {detail.locked_fields.length}
                </Button>
              </div>
              <div className="scrape-controls">
                <span>来源 · {detail.source ?? (detail.local_only ? "仅本地" : "未刮削")}</span>
                {detail.scraped_at && (
                  <span title={detail.scraped_at}>上次成功 · {taskTime(detail.scraped_at)}</span>
                )}
                <Button
                  disabled={busy || detail.local_only}
                  variant="secondary"
                  size="sm"
                  onClick={() => onScrape(detail, false)}
                >
                  <Sparkles aria-hidden />
                  刮削元数据
                </Button>
                {!detail.local_only && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => onScrape(detail, true)}
                  >
                    <RefreshCw aria-hidden />
                    重新刮削
                  </Button>
                )}
              </div>
              {detail.local_only && (
                <p className="text-xs text-muted-foreground">仅本地管理。编辑番号后即可刮削。</p>
              )}
              {detail.scrape_error && (
                <p className="break-all text-destructive">{detail.scrape_error}</p>
              )}
            </section>
            <VersionList
              libraryId={libraryId}
              detail={detail}
              files={files}
              onPlay={onPlayFile}
              refresh={refresh}
              disabled={busy}
              onSplit={() => onOpenChange(false)}
            />
            <section>
              <h3>封面管理</h3>
              <div className="cover-slots">
                {(["portrait", "landscape"] as const).map((kind) => (
                  <CoverSlot
                    key={kind}
                    busy={busy}
                    code={detail.code}
                    kind={kind}
                    path={coverPathFor(detail, kind)}
                    onClear={() => setRemove(kind)}
                    onUpload={() => onUploadCover(kind)}
                  />
                ))}
              </div>
            </section>
            <AnimatePresence>
              {protect && (
                <ProtectionDialog
                  key="protection"
                  detail={detail}
                  refresh={refresh}
                  onClose={() => setProtect(false)}
                />
              )}
              {remove && (
                <ConfirmAction
                  key="remove-cover"
                  inSheet
                  title="移除这张封面？"
                  description="将同时移除该作品在各影片库中共享的封面，只删除应用管理的副本。"
                  confirm="移除"
                  danger
                  onClose={() => setRemove(null)}
                  onConfirm={() => {
                    onClearCover(remove);
                    setRemove(null);
                  }}
                />
              )}
            </AnimatePresence>
          </>
        )}
      </div>
    </div>
  );
}
