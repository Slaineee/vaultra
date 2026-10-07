import { useEffect, useState } from "react";
import { FileText, Save, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import type { MotionMode, ScrapeSource, UiSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

type SettingsDialogProps = {
  open: boolean;
  busy: boolean;
  settings: UiSettings;
  logPath: string | null;
  onOpenChange: (open: boolean) => void;
  onSave: (values: Partial<UiSettings>) => void;
  onVerify: () => void;
  onRequestReset: () => void;
  onOpenLogFolder: () => void;
};

type Draft = {
  source: ScrapeSource;
  baseJavbus: string;
  baseJavlibrary: string;
  proxy: string;
  cacheDays: string;
  delayMs: string;
  timeoutSecs: string;
  motionMode: MotionMode;
};

function draftFrom(settings: UiSettings): Draft {
  return {
    source: settings.scrape_source,
    baseJavbus: settings.scrape_base_javbus,
    baseJavlibrary: settings.scrape_base_javlibrary,
    proxy: settings.scrape_proxy,
    cacheDays: String(settings.scrape_cache_days),
    delayMs: String(settings.scrape_delay_ms),
    timeoutSecs: String(settings.scrape_timeout_secs),
    motionMode: settings.motion_mode,
  };
}

const SOURCES: Array<{ value: ScrapeSource; label: string; hint: string }> = [
  {
    value: "javbus",
    label: "JavBus",
    hint: "搜索全部磁链状态的作品，同番号多作品时由你选择。",
  },
  {
    value: "javlibrary",
    label: "JavLibrary",
    hint: "需要先通过 Cloudflare 人机验证，未验证时不会批量空跑。",
  },
];

const MOTION_OPTIONS: Array<{
  value: MotionMode;
  label: string;
  hint: string;
}> = [
  {
    value: "system",
    label: "跟随系统",
    hint: "按 Windows 的动画效果自动调整。",
  },
  {
    value: "full",
    label: "始终开启",
    hint: "始终播放完整过渡，忽略 Windows 的动画开关。",
  },
  {
    value: "reduced",
    label: "减少动画",
    hint: "主动减少过渡，即使 Windows 允许动画。",
  },
];

function formatStamp(seconds: number): string {
  const date = new Date(seconds * 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function SettingsDialog({
  open,
  busy,
  settings,
  logPath,
  onOpenChange,
  onSave,
  onVerify,
  onRequestReset,
  onOpenLogFolder,
}: SettingsDialogProps) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(settings));
  const verified = settings.scrape_cookie_javlibrary.trim().length > 0;

  useEffect(() => {
    if (open) {
      setDraft(draftFrom(settings));
    }
  }, [open, settings]);

  const number = (value: string, fallback: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.round(parsed) : fallback;
  };

  const selectSource = (source: ScrapeSource) => {
    setDraft((current) => ({ ...current, source }));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="overflow-hidden p-0 sm:max-w-[980px]"
      >
        <div className="flex h-[min(780px,calc(100dvh-2rem))] min-h-0 flex-col">
          <DialogHeader className="shrink-0 border-b border-border/60 px-6 pt-5 pb-4">
            <DialogTitle className="font-display text-xl tracking-[-0.015em]">设置</DialogTitle>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            <div className="flex flex-col gap-5">
              <section className="flex min-w-0 flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <h3 className="text-sm font-semibold">刮削来源</h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    两个站点彼此独立。刮削只使用当前选中的来源，失败不会自动切换。
                  </p>
                </div>

                <RadioGroup
                  className="grid items-stretch gap-3 sm:grid-cols-2"
                  value={draft.source}
                  onValueChange={(value) => {
                    if (value) {
                      selectSource(value as ScrapeSource);
                    }
                  }}
                >
                  {SOURCES.map((source) => {
                    const selected = draft.source === source.value;
                    return (
                      <div
                        className={cn(
                          "interactive-lift flex h-full min-h-[216px] cursor-pointer flex-col rounded-xl p-4",
                          "surface-panel",
                          selected
                            ? "border-primary/55 shadow-[inset_0_1px_0_rgb(255_255_255_/_5%),0_14px_36px_rgb(0_0_0_/_24%),0_0_0_1px_rgb(95_192_221_/_12%)]"
                            : "hover:border-primary/25",
                        )}
                        data-state={selected ? "selected" : "idle"}
                        key={source.value}
                        onClick={() => selectSource(source.value)}
                      >
                        <div className="flex min-h-6 shrink-0 items-center gap-2.5">
                          <RadioGroupItem
                            id={`scrape-source-${source.value}`}
                            value={source.value}
                          />
                          <Label
                            className="cursor-pointer text-sm font-semibold"
                            htmlFor={`scrape-source-${source.value}`}
                            onClick={(event) => event.stopPropagation()}
                          >
                            {source.label}
                          </Label>
                          {selected ? (
                            <Badge className="ml-auto" variant="secondary">
                              当前使用
                            </Badge>
                          ) : null}
                        </div>

                        <div
                          className="mt-5 flex flex-col gap-1.5"
                          data-source-field
                          onClick={(event) => event.stopPropagation()}
                          onPointerDown={(event) => event.stopPropagation()}
                        >
                          <Label
                            className="text-[11px] text-muted-foreground"
                            htmlFor={`scrape-base-${source.value}`}
                          >
                            域名
                          </Label>
                          <Input
                            id={`scrape-base-${source.value}`}
                            placeholder={`https://www.${source.value}.com`}
                            value={
                              source.value === "javbus"
                                ? draft.baseJavbus
                                : draft.baseJavlibrary
                            }
                            onChange={(event) =>
                              setDraft((current) => ({
                                ...current,
                                [source.value === "javbus"
                                  ? "baseJavbus"
                                  : "baseJavlibrary"]: event.currentTarget.value,
                              }))
                            }
                          />
                        </div>

                        <p className="mt-3 min-h-6 text-xs leading-relaxed text-muted-foreground">
                          {source.hint}
                        </p>

                        <div className="mt-auto pt-3">
                          <Separator />

                          {source.value === "javlibrary" ? (
                            <div className="flex h-[58px] items-center justify-between gap-3 pt-3">
                              <div className="flex min-w-0 items-start gap-2">
                                <ShieldCheck
                                  className={cn(
                                    "mt-0.5 size-3.5 shrink-0",
                                    verified
                                      ? "text-primary"
                                      : "text-muted-foreground",
                                  )}
                                  aria-hidden
                                />
                                <div className="min-w-0">
                                  <span className="block text-[11px] font-medium">
                                    Cloudflare 验证
                                  </span>
                                  <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
                                    {verified
                                      ? `已验证 · ${formatStamp(settings.scrape_cookie_javlibrary_at)}`
                                      : "尚未完成。未验证时批量刮削会在请求前停止。"}
                                  </span>
                                </div>
                              </div>
                              <Button
                                disabled={busy}
                                size="xs"
                                type="button"
                                variant={verified ? "outline" : "default"}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  selectSource("javlibrary");
                                  onVerify();
                                }}
                              >
                                {verified ? "重置并验证" : "验证"}
                              </Button>
                            </div>
                          ) : (
                            <div className="flex h-[58px] items-center pt-3">
                              <div className="flex items-start gap-2">
                                <ShieldCheck
                                  className="mt-0.5 size-3.5 shrink-0 text-success"
                                  aria-hidden
                                />
                                <div className="min-w-0">
                                  <span className="block text-[11px] font-medium">
                                    浏览器验证
                                  </span>
                                  <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
                                    无需验证，可直接请求。
                                  </span>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </RadioGroup>
              </section>

              <div className="grid gap-4 md:grid-cols-2">
                <section className="surface-control flex min-w-0 flex-col gap-3 rounded-xl p-4">
                  <div className="flex flex-col gap-1">
                    <h3 className="text-sm font-semibold">网络</h3>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      留空时跟随 Windows 系统代理。
                    </p>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label className="text-[11px]" htmlFor="scrape-proxy">
                      代理服务器
                    </Label>
                    <Input
                      id="scrape-proxy"
                      placeholder="http://127.0.0.1:10878 或 socks5://127.0.0.1:1080"
                      value={draft.proxy}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          proxy: event.currentTarget.value,
                        }))
                      }
                    />
                  </div>
                </section>

                <section className="surface-control flex min-w-0 flex-col gap-3 rounded-xl p-4">
                  <div className="flex flex-col gap-1">
                    <h3 className="text-sm font-semibold">抓取节奏</h3>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      批量刮削按此节奏请求，并优先复用缓存。
                    </p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="flex flex-col gap-1.5">
                      <Label className="text-[11px]" htmlFor="scrape-cache">
                        缓存天数
                      </Label>
                      <Input
                        id="scrape-cache"
                        inputMode="numeric"
                        value={draft.cacheDays}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            cacheDays: event.currentTarget.value,
                          }))
                        }
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label className="text-[11px]" htmlFor="scrape-delay">
                        请求间隔（毫秒）
                      </Label>
                      <Input
                        id="scrape-delay"
                        inputMode="numeric"
                        value={draft.delayMs}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            delayMs: event.currentTarget.value,
                          }))
                        }
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label className="text-[11px]" htmlFor="scrape-timeout">
                        超时（秒）
                      </Label>
                      <Input
                        id="scrape-timeout"
                        inputMode="numeric"
                        value={draft.timeoutSecs}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            timeoutSecs: event.currentTarget.value,
                          }))
                        }
                      />
                    </div>
                  </div>
                </section>
              </div>

              <div className="grid gap-4 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
                <section className="surface-control flex flex-col gap-3 rounded-xl p-4">
                  <div className="flex flex-col gap-1">
                    <h3 className="text-sm font-semibold">重置刮削状态</h3>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      清除验证凭证、缓存和浏览器数据。影片记录、封面与视频文件不受影响。
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-muted-foreground">
                      {verified ? "当前已保存验证凭证" : "当前没有保存的验证凭证"}
                    </span>
                    <Button
                      disabled={busy}
                      size="xs"
                      type="button"
                      variant="outline"
                      onClick={onRequestReset}
                    >
                      重置
                    </Button>
                  </div>
                </section>

                <section className="surface-control flex min-w-0 flex-col gap-3 rounded-xl p-4">
                  <h3 className="text-sm font-semibold">日志</h3>
                  <div className="flex min-w-0 items-center gap-2">
                    <FileText
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">
                      {logPath ?? "日志未启用"}
                    </span>
                    <Button size="xs" variant="ghost" onClick={onOpenLogFolder}>
                      打开
                    </Button>
                  </div>
                </section>
              </div>

              <section className="surface-control flex flex-col gap-3 rounded-xl p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-col gap-1">
                  <Label
                    className="text-sm font-semibold"
                    htmlFor="motion-mode"
                  >
                    动画效果
                  </Label>
                  <p
                    className="text-xs leading-relaxed text-muted-foreground"
                    id="motion-mode-hint"
                  >
                    {MOTION_OPTIONS.find((option) => option.value === draft.motionMode)
                      ?.hint ?? MOTION_OPTIONS[0].hint}
                  </p>
                </div>
                <Select
                  value={draft.motionMode}
                  onValueChange={(value) =>
                    setDraft((current) => ({
                      ...current,
                      motionMode: value as MotionMode,
                    }))
                  }
                >
                  <SelectTrigger
                    aria-describedby="motion-mode-hint"
                    className="w-full shrink-0 sm:w-36"
                    id="motion-mode"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end" position="popper">
                    <SelectGroup>
                      {MOTION_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </section>
            </div>
          </div>

          <DialogFooter className="shrink-0 border-t border-border/60 bg-popover px-6 py-4">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button
              disabled={busy}
              type="button"
              onClick={() => {
                onSave({
                  scrape_source: draft.source,
                  scrape_base_javbus: draft.baseJavbus.trim(),
                  scrape_base_javlibrary: draft.baseJavlibrary.trim(),
                  scrape_proxy: draft.proxy.trim(),
                  scrape_cache_days: number(draft.cacheDays, settings.scrape_cache_days),
                  scrape_delay_ms: number(draft.delayMs, settings.scrape_delay_ms),
                  scrape_timeout_secs: number(
                    draft.timeoutSecs,
                    settings.scrape_timeout_secs,
                  ),
                  motion_mode: draft.motionMode,
                });
                onOpenChange(false);
              }}
            >
              <Save className="size-4" aria-hidden />
              保存设置
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
