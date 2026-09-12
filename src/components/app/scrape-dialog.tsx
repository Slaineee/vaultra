import { useEffect, useState } from "react";
import { Cloud, Database, FileText, Globe } from "lucide-react";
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { ScrapeSource, UiSettings } from "@/lib/types";

type ScrapeDialogProps = {
  open: boolean;
  settings: UiSettings;
  busy: boolean;
  pendingCount: number;
  logPath: string | null;
  onOpenChange: (open: boolean) => void;
  onOpenLogFolder: () => void;
  onSave: (values: Partial<UiSettings>) => void;
  onScrapeMissing: () => void;
  onScrapeAll: () => void;
};

type Draft = {
  source: ScrapeSource;
  fallback: boolean;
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
    fallback: settings.scrape_fallback,
    baseJavbus: settings.scrape_base_javbus,
    baseJavlibrary: settings.scrape_base_javlibrary,
    proxy: settings.scrape_proxy,
    cacheDays: String(settings.scrape_cache_days),
    delayMs: String(settings.scrape_delay_ms),
    timeoutSecs: String(settings.scrape_timeout_secs),
  };
}

export function ScrapeDialog({
  open,
  settings,
  busy,
  pendingCount,
  logPath,
  onOpenChange,
  onOpenLogFolder,
  onSave,
  onScrapeMissing,
  onScrapeAll,
}: ScrapeDialogProps) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(settings));

  useEffect(() => {
    if (open) {
      setDraft(draftFrom(settings));
    }
  }, [open, settings]);

  const number = (value: string, fallback: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.round(parsed) : fallback;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>刮削设置</DialogTitle>
          <DialogDescription>
            元数据抓取在 Rust 侧完成，只把结果写入应用数据目录，不动视频文件。
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label>来源</Label>
            <ToggleGroup
              aria-label="刮削来源"
              className="w-full rounded-md border border-border p-0.5"
              size="sm"
              spacing={0}
              type="single"
              value={draft.source}
              onValueChange={(value) => {
                if (value) {
                  setDraft({ ...draft, source: value as ScrapeSource });
                }
              }}
            >
              <ToggleGroupItem className="flex-1" value="javbus">
                JavBus
              </ToggleGroupItem>
              <ToggleGroupItem className="flex-1" value="javlibrary">
                JavLibrary
              </ToggleGroupItem>
              <ToggleGroupItem className="flex-1" value="auto">
                自动（JavBus 优先）
              </ToggleGroupItem>
            </ToggleGroup>
            <ToggleGroup
              aria-label="失败回退"
              className="rounded-md border border-border p-0.5"
              size="sm"
              spacing={0}
              type="single"
              value={draft.fallback ? "1" : "0"}
              onValueChange={(value) => {
                if (value) {
                  setDraft({ ...draft, fallback: value === "1" });
                }
              }}
            >
              <ToggleGroupItem value="1">主源失败时回退到另一个来源</ToggleGroupItem>
              <ToggleGroupItem value="0">只用选定的来源</ToggleGroupItem>
            </ToggleGroup>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="scrape-base-javbus">JavBus 域名</Label>
              <Input
                id="scrape-base-javbus"
                placeholder="https://www.javbus.com"
                value={draft.baseJavbus}
                onChange={(event) =>
                  setDraft({ ...draft, baseJavbus: event.currentTarget.value })
                }
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="scrape-base-javlibrary">JavLibrary 域名</Label>
              <Input
                id="scrape-base-javlibrary"
                placeholder="https://www.javlibrary.com"
                value={draft.baseJavlibrary}
                onChange={(event) =>
                  setDraft({ ...draft, baseJavlibrary: event.currentTarget.value })
                }
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="scrape-proxy">代理（留空则跟随系统代理）</Label>
            <Input
              id="scrape-proxy"
              placeholder="http://127.0.0.1:10878 或 socks5://127.0.0.1:1080"
              value={draft.proxy}
              onChange={(event) =>
                setDraft({ ...draft, proxy: event.currentTarget.value })
              }
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="scrape-cache">缓存天数</Label>
              <Input
                id="scrape-cache"
                inputMode="numeric"
                value={draft.cacheDays}
                onChange={(event) =>
                  setDraft({ ...draft, cacheDays: event.currentTarget.value })
                }
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="scrape-delay">请求间隔（毫秒）</Label>
              <Input
                id="scrape-delay"
                inputMode="numeric"
                value={draft.delayMs}
                onChange={(event) =>
                  setDraft({ ...draft, delayMs: event.currentTarget.value })
                }
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="scrape-timeout">超时（秒）</Label>
              <Input
                id="scrape-timeout"
                inputMode="numeric"
                value={draft.timeoutSecs}
                onChange={(event) =>
                  setDraft({ ...draft, timeoutSecs: event.currentTarget.value })
                }
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 rounded-lg border border-border bg-card/60 p-3">
            <Button
              disabled={busy || pendingCount === 0}
              size="sm"
              onClick={onScrapeMissing}
            >
              <Database className="size-4" aria-hidden />
              刮削缺失元数据（{pendingCount}）
            </Button>
            <Button disabled={busy} size="sm" variant="secondary" onClick={onScrapeAll}>
              <Cloud className="size-4" aria-hidden />
              全部重新刮削（覆盖）
            </Button>
            <p className="w-full text-[11px] text-muted-foreground">
              默认只填空字段，不会覆盖你手动编辑过的内容；"全部重新刮削"会覆盖已有字段。
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-border bg-card/40 px-3 py-2">
          <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">
            {logPath ?? "日志未启用"}
          </span>
          <Button size="xs" variant="ghost" onClick={onOpenLogFolder}>
            打开日志文件夹
          </Button>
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
                scrape_fallback: draft.fallback,
                scrape_base_javbus: draft.baseJavbus.trim(),
                scrape_base_javlibrary: draft.baseJavlibrary.trim(),
                scrape_proxy: draft.proxy.trim(),
                scrape_cache_days: number(draft.cacheDays, settings.scrape_cache_days),
                scrape_delay_ms: number(draft.delayMs, settings.scrape_delay_ms),
                scrape_timeout_secs: number(draft.timeoutSecs, settings.scrape_timeout_secs),
              });
              onOpenChange(false);
            }}
          >
            <Globe className="size-4" aria-hidden />
            保存设置
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
