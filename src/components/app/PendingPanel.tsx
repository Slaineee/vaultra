import { useMemo, useState } from "react";
import { FolderSearch, RotateCcw, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/api";
import { pickVideoFile } from "@/lib/pickers";
import type { PendingFile } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Blank } from "./ActionFeedback";
import { FileMatch } from "./FileMatch";

type Props = {
  libraryId: number;
  items: PendingFile[];
  busy: boolean;
  onBusy: (v: boolean) => void;
  refresh: () => Promise<void>;
};

export function PendingPanel({ libraryId, items, busy, onBusy, refresh }: Props) {
  const [mode, setMode] = useState("pending");
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [limit, setLimit] = useState(80);
  const filtered = useMemo(
    () =>
      items.filter(
        (f) =>
          f.ignored === (mode === "ignored") &&
          (mode !== "same" || f.reason === "same_code") &&
          (f.path + " " + (f.suggested_code ?? ""))
            .toLowerCase()
            .includes(text.trim().toLowerCase()),
      ),
    [mode, text, items],
  );
  const active = filtered.find((f) => f.id === selected) ?? filtered[0];
  const ignore = async (row: PendingFile) => {
    onBusy(true);
    try {
      await api.ignorePending(libraryId, row.id, !row.ignored);
      await refresh();
    } catch (error) {
      toast.error("更改待处理状态失败", { description: String(error) });
    } finally {
      onBusy(false);
    }
  };
  const locate = async (row: PendingFile) => {
    onBusy(true);
    try {
      const next = await pickVideoFile();
      if (!next) return;
      await api.relinkFile(libraryId, row.id, next, true);
      await refresh();
      toast.success("已重新定位文件");
    } catch (error) {
      toast.error("无法重新定位", { description: String(error) });
    } finally {
      onBusy(false);
    }
  };
  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <div className="flex min-h-0 flex-col gap-3 border-r py-4 pr-4">
        <ToggleGroup
          type="single"
          value={mode}
          disabled={busy}
          size="sm"
          aria-label="待处理范围"
          onValueChange={(value) => {
            if (value) {
              setMode(value);
              setSelected(null);
              setLimit(80);
            }
          }}
        >
          <ToggleGroupItem value="pending">待匹配</ToggleGroupItem>
          <ToggleGroupItem value="same">同番号</ToggleGroupItem>
          <ToggleGroupItem value="ignored">已忽略</ToggleGroupItem>
        </ToggleGroup>
        <Input
          className="h-8"
          disabled={busy}
          aria-label="搜索待处理"
          placeholder={"文件名、路径或番号 · " + filtered.length + " 项"}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setLimit(80);
          }}
        />
        <div key={mode + text} className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-1">
          {!active && (
            <Blank
              title={
                text
                  ? "没有匹配的文件"
                  : mode === "ignored"
                    ? "没有已忽略的文件"
                    : mode === "same"
                      ? "没有同番号冲突"
                      : "当前没有待处理文件"
              }
            />
          )}
          {filtered.slice(0, limit).map((file) => (
            <Button
              key={file.id}
              disabled={busy}
              variant="ghost"
              aria-pressed={active?.id === file.id}
              title={file.path}
              onClick={() => setSelected(file.id)}
              className={cn(
                "h-auto w-full min-w-0 flex-col items-start gap-1.5 px-3 py-2.5",
                active?.id === file.id && "bg-brand-soft hover:bg-brand-soft",
              )}
            >
              <span className="block w-full truncate text-left">{file.file_name}</span>
              <span className="flex w-full min-w-0 items-center gap-2 text-xs font-normal text-muted-foreground">
                <Badge variant="outline" className="shrink-0">
                  {file.reason === "same_code"
                    ? "同番号"
                    : file.suggested_code
                      ? "待确认"
                      : "未识别"}
                </Badge>
                <span className="truncate">
                  {file.suggested_code ?? file.path.slice(0, -file.file_name.length)}
                </span>
              </span>
            </Button>
          ))}
          {limit < filtered.length && (
            <Button variant="ghost" onClick={() => setLimit((n) => n + 80)}>
              显示更多
            </Button>
          )}
        </div>
      </div>
      <div className="min-w-0 overflow-y-auto py-4 pr-2 pl-5" key={active?.path ?? "empty"}>
        {!active ? (
          <Blank title={mode === "ignored" ? "忽略的文件会留在这里" : "选择文件进行匹配"}>
            扫描时没有识别到番号，或发现同番号的其他文件时，可在这里决定如何入库。
          </Blank>
        ) : (
          <div className="grid min-w-0 gap-3">
            <div className="min-w-0">
              <h3 className="text-base font-semibold break-all">{active.file_name}</h3>
              <p className="mt-1 text-xs leading-relaxed break-all text-muted-foreground select-text">
                {active.path}
              </p>
              <div className="mt-2 flex items-center gap-2">
                {!active.ignored && (
                  <Button
                    variant="secondary"
                    size="xs"
                    disabled={busy}
                    onClick={() => void locate(active)}
                  >
                    <FolderSearch data-icon="inline-start" aria-hidden strokeWidth={1.5} />
                    重新定位
                  </Button>
                )}
                <Button
                  variant={active.ignored ? "secondary" : "ghost"}
                  size="xs"
                  disabled={busy}
                  onClick={() => void ignore(active)}
                >
                  {active.ignored ? (
                    <RotateCcw data-icon="inline-start" strokeWidth={1.5} aria-hidden />
                  ) : (
                    <EyeOff data-icon="inline-start" strokeWidth={1.5} aria-hidden />
                  )}
                  {active.ignored ? "恢复到待匹配" : "忽略此文件"}
                </Button>
              </div>
            </div>
            {active.ignored ? (
              <p className="text-sm text-muted-foreground">
                扫描会跳过这个路径。恢复后可以手动匹配。
              </p>
            ) : (
              <FileMatch
                fileId={active.id}
                libraryId={libraryId}
                code={active.suggested_code ?? ""}
                busy={busy}
                onBusy={onBusy}
                onDone={refresh}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
