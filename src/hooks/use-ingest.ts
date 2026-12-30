import { useCallback, useRef } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { pickVideoFiles } from "@/lib/pickers";
import { formatScanFeedback, formatScanFailure } from "@/lib/scan-feedback";
import type { ManagementTab, ScanOutcome } from "@/lib/types";
import { useDragDrop } from "./use-drag-drop";
import { useScanProgress } from "./use-scan-progress";

export function useIngest(
  id: number | null,
  enabled: boolean,
  refresh: () => Promise<void>,
  setBusy: (action: string | null) => void,
  manage: (id: number, tab: ManagementTab) => void,
  logs: () => void,
) {
  const { progress, setProgress, clear } = useScanProgress();
  const active = useRef(false);
  const counter = useRef(0);
  const current = useRef(id);
  current.current = id;
  const ingest = useCallback(
    async function run(paths?: string[]): Promise<boolean> {
      if (id === null || current.current !== id || active.current || paths?.length === 0)
        return false;
      const seq = ++counter.current;
      active.current = true;
      setBusy(paths ? "add" : "scan");
      setProgress({
        phase: "scanning",
        current: 0,
        total: 0,
        message: paths ? "正在添加" : "正在扫描",
      });
      try {
        const stats: ScanOutcome = paths
          ? await api.addVideoFiles(id, paths)
          : await api.scanLibrary(id);
        const processed = stats.matched + stats.unmatched + stats.conflicts + stats.ignored;
        const feedback = formatScanFeedback(stats);
        const message = paths ? feedback.message.replace("扫描", "添加") : feedback.message;
        setProgress({
          phase: stats.complete ? "complete" : "partial",
          current: processed,
          total: processed,
          message,
        });
        const action = stats.unmatched
          ? { label: "查看待处理", onClick: () => manage(id, "pending") }
          : feedback.showLogAction
            ? { label: "打开日志", onClick: logs }
            : undefined;
        toast[feedback.tone](message, {
          description: feedback.description,
          duration: action ? 12000 : 4500,
          action,
        });
        await refresh();
        return true;
      } catch (error) {
        const failure = formatScanFailure(error);
        toast.error(paths ? "添加失败，请检查文件路径" : failure.message, {
          description: failure.description,
          action: { label: "重试", onClick: () => void run(paths) },
        });
        return false;
      } finally {
        active.current = false;
        setBusy(null);
        window.setTimeout(() => {
          if (seq === counter.current) clear();
        }, 1200);
      }
    },
    [id, clear, setBusy, setProgress, refresh, manage, logs],
  );
  const onDrop = useCallback(
    (paths: string[]) => {
      void ingest(paths);
    },
    [ingest],
  );
  const dragging = useDragDrop(onDrop, id !== null && enabled);
  const pickFiles = async () => {
    try {
      await ingest(await pickVideoFiles());
    } catch (error) {
      toast.error("选择文件失败", { description: String(error) });
    }
  };
  return { dragging, progress, pickFiles, addPaths: ingest, scanLibrary: () => ingest() };
}
