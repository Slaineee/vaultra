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
import {
  formatDate,
  formatDuration,
  formatFileSize,
  formatResolution,
} from "@/lib/format";
import type { CoverKind, MovieDetail, MovieFile, MovieMetaInput } from "@/lib/types";

type MovieDetailSheetProps = {
  open: boolean;
  busyAction: string | null;
  detail: MovieDetail | null;
  files: MovieFile[];
  loading: boolean;
  onOpenChange: (open: boolean) => void;
  onPlay: (detail: MovieDetail) => void;
  onToggleFavorite: (detail: MovieDetail) => void;
  onSaveMeta: (input: Omit<MovieMetaInput, "movie_id">) => Promise<boolean>;
  onUploadCover: (kind: CoverKind) => void;
  onClearCover: (kind: CoverKind) => void;
  onExtractCover: (detail: MovieDetail) => void;
  onScrape: (detail: MovieDetail, force: boolean) => void;
};

type MetaForm = {
  title: string;
  code: string;
  category: string;
  series: string;
  studio: string;
  release_date: string;
  durationMinutes: string;
  description: string;
  my_rating: string;
};

function formFrom(detail: MovieDetail): MetaForm {
  return {
    title: detail.title ?? "",
    code: detail.code,
    category: detail.category ?? "",
    series: detail.series ?? "",
    studio: detail.studio ?? "",
    release_date: detail.release_date ?? "",
    durationMinutes:
      detail.duration && detail.duration > 0
        ? String(Math.round(detail.duration / 60))
        : "",
    description: detail.description ?? "",
    my_rating: detail.my_rating !== null ? String(detail.my_rating) : "",
  };
}

export function MovieDetailSheet({
  open,
  busyAction,
  detail,
  files,
  loading,
  onOpenChange,
  onPlay,
  onToggleFavorite,
  onSaveMeta,
  onUploadCover,
  onClearCover,
  onExtractCover,
  onScrape,
}: MovieDetailSheetProps) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<MetaForm | null>(null);

  useEffect(() => {
    setEditing(false);
    setForm(detail ? formFrom(detail) : null);
  }, [detail]);

  const busy = busyAction !== null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="glass-transient w-full overflow-y-auto sm:max-w-[520px]">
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
              <section className="grid gap-2 sm:grid-cols-[160px_minmax(0,1fr)]">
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
                  onExtract={() => onExtractCover(detail)}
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
                  variant="ghost"
                  onClick={() => {
                    setForm(formFrom(detail));
                    setEditing(true);
                  }}
                >
                  <Pencil className="size-4" aria-hidden />
                  编辑
                </Button>
                <Button
                  disabled={busy}
                  variant="secondary"
                  onClick={() => onScrape(detail, false)}
                >
                  <Sparkles className="size-4" aria-hidden />
                  刮削元数据
                </Button>
              </div>

              <Separator />

              {editing && form ? (
                <form
                  className="grid gap-3"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const minutes = Number(form.durationMinutes);
                    const rating = Number(form.my_rating);
                    const saved = await onSaveMeta({
                      title: form.title,
                      code: form.code,
                      description: form.description,
                      category: form.category,
                      series: form.series,
                      studio: form.studio,
                      release_date: form.release_date,
                      duration:
                        form.durationMinutes.trim() && Number.isFinite(minutes)
                          ? Math.max(0, Math.round(minutes * 60))
                          : null,
                      my_rating:
                        form.my_rating.trim() && Number.isFinite(rating)
                          ? Math.round(rating)
                          : null,
                    });
                    if (saved) {
                      setEditing(false);
                    }
                  }}
                >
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
                          setForm({
                            ...form,
                            durationMinutes: event.currentTarget.value,
                          })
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
                        value={form.release_date}
                        onChange={(event) =>
                          setForm({ ...form, release_date: event.currentTarget.value })
                        }
                      />
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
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
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="meta-rating">我的评分（0-10）</Label>
                    <Input
                      id="meta-rating"
                      max="10"
                      min="0"
                      type="number"
                      value={form.my_rating}
                      onChange={(event) =>
                        setForm({ ...form, my_rating: event.currentTarget.value })
                      }
                    />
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
              ) : (
                <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[84px_minmax(0,1fr)]">
                  {[
                    ["番号", detail.code],
                    ["标题", detail.title],
                    ["类别", detail.category],
                    ["系列", detail.series],
                    ["发行商", detail.studio],
                    ["导演", detail.director],
                    ["演员", detail.actors],
                    ["发行日期", formatDate(detail.release_date)],
                    ["时长", formatDuration(detail.duration)],
                    [
                      "我的评分",
                      detail.my_rating !== null ? `${detail.my_rating} / 10` : null,
                    ],
                  ].map(([label, value]) => (
                    <div className="contents" key={label}>
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="min-w-0 break-words">
                        {value ?? <span className="text-muted-foreground">未填写</span>}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}

              <section className="rounded-lg border border-border bg-card/60 p-3 text-xs">
                <p className="text-muted-foreground">
                  刮削来源：{detail.source ?? "未刮削"}
                </p>
                <p className="mt-1 text-muted-foreground">
                  上次成功：{detail.scraped_at ?? "从未"}
                </p>
                {detail.scrape_error ? (
                  <p className="mt-1 text-destructive">
                    上次失败：{detail.scrape_error}
                  </p>
                ) : null}
              </section>

              {!editing && detail.description ? (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {detail.description}
                </p>
              ) : null}

              <Separator />

              <section className="space-y-2">
                <h3 className="text-xs font-medium text-muted-foreground">文件</h3>
                <ul className="space-y-1.5">
                  {files.map((file) => (
                    <li
                      className="rounded-md border border-border bg-card/60 px-3 py-2"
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
