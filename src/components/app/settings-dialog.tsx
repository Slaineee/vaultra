import { useEffect, useState } from "react";
import { FileText, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import type { ScrapeSource, UiSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

type SettingsDialogProps = {
  open: boolean;
  busy: boolean;
  settings: UiSettings;
  logPath: string | null;
  onOpenChange: (open: boolean) => void;
  onSave: (values: Partial<UiSettings>) => void;
  /** Opens the browser-check window for the source that needs it. */
  onVerify: () => void;
  /** Opens the confirmation for clearing credential, cache and webview data. */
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
  };
}

const SOURCES: Array<{ value: ScrapeSource; label: string; hint: string }> = [
  {
    value: "javbus",
    label: "JavBus",
    hint: "有磁链与无磁链的作品都会搜索，同番号多作品时可选择",
  },
  {
    value: "javlibrary",
    label: "JavLibrary",
    hint: "需要浏览器人机验证；未验证时批量刮削会在请求前停止",
  },
];

/** `MM-DD HH:mm` in local time, used for the stored-cookie stamp. */
function formatStamp(seconds: number): string {
  const date = new Date(seconds * 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Global settings: scrape source, network route and log location. */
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
      <DialogContent className="max-h-[calc(100dvh-2.5rem)] overflow-y-auto sm:max-w-[960px]">
        <DialogHeader>
          <DialogTitle>设置</DialogTitle>
          <DialogDescription>
            抓取与网络选项只影响 Vaultra 自己，不会改动影片文件。
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-6 md:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.85fr)]">
          <section className="min-w-0 space-y-3">
            <div className="space-y-1">
              <h3 className="text-[13px] font-medium">刮削来源</h3>
              <p className="text-[11px] text-muted-foreground">
                两个站点各自独立设置，刮削只使用选中的那一个，失败时直接报错，不会自动切换。
              </p>
            </div>

            <RadioGroup
              className="grid items-stretch gap-3 md:grid-cols-2"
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
                      "flex min-h-[246px] cursor-pointer flex-col rounded-lg border px-3 py-3 transition-[background-color,border-color,box-shadow] duration-150",
                      selected
                        ? "border-primary/45 bg-brand-soft shadow-[inset_0_0_0_1px_rgb(95_192_221_/_10%)]"
                        : "border-border hover:border-border/90 hover:bg-accent/35",
                    )}
                    key={source.value}
                    onClick={() => selectSource(source.value)}
                  >
                    <div className="flex items-center gap-2.5">
                      <RadioGroupItem
                        id={`scrape-source-${source.value}`}
                        value={source.value}
                      />
                      <Label
                        className="cursor-pointer text-[13px] font-medium"
                        htmlFor={`scrape-source-${source.value}`}
                        onClick={(event) => event.stopPropagation()}
                      >
                        {source.label}
                      </Label>
                      {selected ? (
                        <span className="ml-auto rounded-full bg-primary/15 px-2 py-0.5 text-[10px] leading-none text-primary">
                          当前使用
                        </span>
                      ) : null}
                    </div>

                    <div
                      className="mt-3 grid gap-1.5 pl-6"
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

                    <p className="mt-3 pl-6 text-[11px] leading-relaxed text-muted-foreground">
                      {source.hint}
                    </p>

                    {source.value === "javlibrary" ? (
                      <div className="mt-auto flex items-center gap-2 pt-3 pl-6">
                        <span
                          aria-hidden
                          className={cn(
                            "size-1.5 shrink-0 rounded-full",
                            verified ? "bg-primary" : "bg-muted-foreground/40",
                          )}
                        />
                        <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">
                          {verified
                            ? `已验证 · ${formatStamp(settings.scrape_cookie_javlibrary_at)}`
                            : "未验证，刮削会被 Cloudflare 拦截"}
                        </span>
                        <Button
                          disabled={busy}
                          size="xs"
                          type="button"
                          variant="outline"
                          onClick={(event) => {
                            event.stopPropagation();
                            selectSource("javlibrary");
                            onVerify();
                          }}
                        >
                          验证
                        </Button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </RadioGroup>
          </section>

          <div className="min-w-0 space-y-4">
            <section className="space-y-3">
              <div className="space-y-1">
                <h3 className="text-[13px] font-medium">网络</h3>
                <p className="text-[11px] text-muted-foreground">
                  留空则跟随 Windows 系统代理设置。
                </p>
              </div>
              <div className="grid gap-1.5">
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

            <Separator />

            <section className="space-y-3">
              <h3 className="text-[13px] font-medium">抓取节奏</h3>
              <div className="grid gap-3">
                <div className="grid gap-1.5">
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
                <div className="grid gap-1.5">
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
                <div className="grid gap-1.5">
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

            <Separator />

            <section className="space-y-2">
              <div className="space-y-1">
                <h3 className="text-[13px] font-medium">重置刮削状态</h3>
                <p className="text-[11px] text-muted-foreground">
                  清除验证凭证、全部来源的元数据缓存，以及应用内浏览器的 cookie
                  与网页缓存。影片记录、封面与视频文件不受影响。
                </p>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-border bg-card/50 px-3 py-2">
                <span className="min-w-0 flex-1 text-[11px] text-muted-foreground">
                  {verified ? "当前已保存验证凭证" : "当前没有保存的验证凭证"}
                </span>
                <Button size="xs" type="button" variant="outline" onClick={onRequestReset}>
                  重置
                </Button>
              </div>
            </section>

            <Separator />

            <section className="space-y-2">
              <h3 className="text-[13px] font-medium">日志</h3>
              <div className="flex items-center gap-2 rounded-lg border border-border bg-card/50 px-3 py-2">
                <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">
                  {logPath ?? "日志未启用"}
                </span>
                <Button size="xs" variant="ghost" onClick={onOpenLogFolder}>
                  打开日志文件夹
                </Button>
              </div>
            </section>
          </div>
        </div>

        <DialogFooter>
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
              });
              onOpenChange(false);
            }}
          >
            <Save className="size-4" aria-hidden />
            保存设置
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
