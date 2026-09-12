import { useEffect, useState } from "react";
import { Clock, Film, Pencil, Play, Sparkles, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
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
import { formatDate, formatDuration, formatFileSize, formatResolution } from "@/lib/format";
import type { CoverKind, MovieDetail, MovieFile, MovieMetaInput } from "@/lib/types";

type MovieDetailSheetProps = {
  open: boolean;
  busyAction: string | null;
  detail: MovieDetail | null;
  files: MovieFile[];
  loading: boolean;
  /** Open directly in edit mode (context menu → 修改信息). */
  startEditing: boolean;
  onOpenChange: (open: boolean) => void;
  onPlay: (detail: MovieDetail) => void;
  onToggleFavorite: (detail: MovieDetail) => void;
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
    ["番号", detail.code],
    ["标题", detail.title],
    ["演员", detail.actors],
    ["导演", detail.director],
    ["制作商", detail.maker],
    ["发行商", detail.studio],
    ["系列", detail.series],
    ["类别", detail.category],
    ["发行日期", formatDate(detail.release_date)],
    ["时长", detail.duration && detail.duration > 0 ? formatDuration(detail.duration) : null],
  ];
  return rows.filter((row): row is [string, string] => Boolean(row[1]?.trim()));
}

export function MovieDetailSheet({
  open,
  busyAction,
  detail,
  files,
  loading,
  startEditing,
  onOpenChange,
  onPlay,
  onToggleFavorite,
  onSaveMeta,
  onUploadCover,
  onClearCover,
  onScrape,
}: MovieDetailSheetProps) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<MetaForm | null>(null);

  useEffect(() => {
    setEditing(false);
    setForm(detail ? formFrom(detail) : null);
  }, [detail]);

  useEffect(() => {
    if (startEditing && detail) {
      setForm(formFrom(detail));
      setEditing(true);
    }
  }, [startEditing, detail]);

  const busy = busyAction !== null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="glass-transient w-full overflow-y-auto sm:max-w-[540px]">
        {detail ? (
          <>
            <SheetHeader className="gap-1">
              <p className="font-mono text-xs tracking-wider text-primary">{detail.code}</p>
              <SheetTitle className="font-display text-xl leading-snug">
                {detail.title?.trim() || "未命名影片"}
              </SheetTitle>
              <SheetDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3.5" aria-hidden />
                  {formatDuration(detail.duration)}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Film className="size-3.5" aria-hidden />
                  {files.length} 个文件
                </span>
                {detail.favorite ? (
                  <span className="inline-flex items-center gap-1 text-primary">
                    <Star className="size-3.5 fill-current" aria-hidden />
                    已收藏
                  </span>
                ) : null}
                {detail.watched_at ? <span>已看</span> : null}
              </SheetDescription>
            </SheetHeader>

            <div className="space-y-5 px-4 pb-6">
              <section className="grid gap-3 sm:grid-cols-[150px_minmax(0,1fr)]">
                <CoverSlot
                  busy={busy}
                  code={detail.code}
                  kind="portrait"
                  path={detail.cover_portrait}
                  onClear={() => onClearCover("portrait")}
                  onUpload={() => onUploadCover("portrait")}
                />
                <CoverSlot
                  busy={busy}
                  code={detail.code}
                  kind="landscape"
                  path={detail.cover_landscape}
                  onClear={() => onClearCover("landscape")}
                  onUpload={() => onUploadCover("landscape")}
                />
              </section>

              <div className="flex flex-wrap gap-2">
                <Button disabled={busy} onClick={() => onPlay(detail)}>
                  <Play className="size-4" aria-hidden />
                  播放
                </Button>
                <Button
                  disabled={busy}
                  variant="secondary"
                  onClick={() => onToggleFavorite(detail)}
                >
                  <Star className="size-4" aria-hidden />
                  {detail.favorite ? "取消收藏" : "收藏"}
                </Button>
                <Button
                  disabled={busy || editing}
                  variant="secondary"
                  onClick={() => onScrape(detail, false)}
                >
                  <Sparkles className="size-4" aria-hidden />
                  刮削元数据
                </Button>
                <Button
                  disabled={busy || editing}
                  variant="ghost"
                  onClick={() => {
                    setForm(formFrom(detail));
                    setEditing(true);
                  }}
                >
                  <Pencil className="size-4" aria-hidden />
                  编辑
                </Button>
              </div>

              <Separator />

              {editing && form ? (
                <form
                  className="grid gap-3"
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
                        required
                        value={form.code}
                        onChange={(event) =>
                          setForm({ ...form, code: event.currentTarget.value })
                        }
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
                        onChange={(event) =>
                          setForm({ ...form, durationMinutes: event.currentTarget.value })
                        }
                      />
                    </div>
                  </div>

                  <div className="grid gap-1.5">
                    <Label htmlFor="meta-title">标题</Label>
                    <Input
                      id="meta-title"
                      value={form.title}
                      onChange={(event) =>
                        setForm({ ...form, title: event.currentTarget.value })
                      }
                    />
                  </div>

                  <div className="grid gap-1.5">
                    <Label htmlFor="meta-actors">演员</Label>
                    <Input
                      id="meta-actors"
                      placeholder="用逗号分隔多个演员"
                      value={form.actors}
                      onChange={(event) =>
                        setForm({ ...form, actors: event.currentTarget.value })
                      }
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="grid gap-1.5">
                      <Label htmlFor="meta-director">导演</Label>
                      <Input
                        id="meta-director"
                        value={form.director}
                        onChange={(event) =>
                          setForm({ ...form, director: event.currentTarget.value })
                        }
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor="meta-maker">制作商</Label>
                      <Input
                        id="meta-maker"
                        value={form.maker}
                        onChange={(event) =>
                          setForm({ ...form, maker: event.currentTarget.value })
                        }
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="grid gap-1.5">
                      <Label htmlFor="meta-studio">发行商</Label>
                      <Input
                        id="meta-studio"
                        value={form.studio}
                        onChange={(event) =>
                          setForm({ ...form, studio: event.currentTarget.value })
                        }
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor="meta-series">系列</Label>
                      <Input
                        id="meta-series"
                        value={form.series}
                        onChange={(event) =>
                          setForm({ ...form, series: event.currentTarget.value })
                        }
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
                        onChange={(event) =>
                          setForm({ ...form, category: event.currentTarget.value })
                        }
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor="meta-release">发行日期</Label>
                      <Input
                        id="meta-release"
                        placeholder="2024-05-01"
                        value={form.releaseDate}
                        onChange={(event) =>
                          setForm({ ...form, releaseDate: event.currentTarget.value })
                        }
                      />
                    </div>
                  </div>

                  <div className="grid gap-1.5">
                    <Label htmlFor="meta-description">简介</Label>
                    <Textarea
                      id="meta-description"
                      rows={4}
                      value={form.description}
                      onChange={(event) =>
                        setForm({ ...form, description: event.currentTarget.value })
                      }
                    />
                  </div>

                  <div className="flex gap-2">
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
                      <X className="size-4" aria-hidden />
                      取消
                    </Button>
                  </div>
                </form>
              ) : detailRows(detail).length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  还没有元数据。点击「刮削元数据」自动获取，或点击「编辑」手动填写。
                </p>
              ) : (
                <dl className="grid grid-cols-[68px_minmax(0,1fr)] gap-x-4 gap-y-2">
                  {detailRows(detail).map(([label, value]) => (
                    <div className="contents" key={label}>
                      <dt className="text-xs leading-6 text-muted-foreground">{label}</dt>
                      <dd className="min-w-0 leading-6 break-words">{value}</dd>
                    </div>
                  ))}
                </dl>
              )}

              {!editing && detail.description ? (
                <p className="text-[13px] leading-relaxed text-muted-foreground">
                  {detail.description}
                </p>
              ) : null}

              <section className="rounded-lg border border-border bg-card/50 px-3 py-2 text-[11px] text-muted-foreground">
                <span>刮削来源：{detail.source ?? "未刮削"}</span>
                <span className="mx-2 text-border">·</span>
                <span>上次成功：{detail.scraped_at ?? "从未"}</span>
                {detail.scrape_error ? (
                  <p className="mt-1 text-destructive">上次失败：{detail.scrape_error}</p>
                ) : null}
              </section>

              <Separator />

              <section className="space-y-2">
                <h3 className="text-xs font-medium text-muted-foreground">文件</h3>
                <ul className="space-y-1.5">
                  {files.map((file) => (
                    <li
                      className="rounded-md border border-border bg-card/50 px-3 py-2"
                      key={file.id}
                    >
                      <p className="truncate font-mono text-[11px] break-all text-muted-foreground">
                        {file.path}
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {file.is_primary ? "主文件 · " : ""}
                        {formatResolution(file.width, file.height) ?? "分辨率未知"} ·{" "}
                        {formatFileSize(file.size)}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </>
        ) : (
          <div className="space-y-3 p-4">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-24 w-full" />
            {loading ? null : (
              <p className="text-sm text-muted-foreground">没有可显示的影片。</p>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
