import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { api, scrapeFailure } from "@/lib/api";
import { SOURCE_NAMES } from "@/lib/preferences";
import type { ManagementTab, ScrapeCandidate, ScrapeSource } from "@/lib/types";
import { useScrapeProgress } from "./use-scrape-progress";

export type SingleTarget = { movieId: number; code: string; force: boolean; candidateUrl?: string };
export type BatchTarget = { onlyMissing: boolean; force: boolean; ids?: number[] };
type Target = SingleTarget | BatchTarget;

export function useScraping(
  id: number | null,
  source: ScrapeSource,
  refresh: () => Promise<void>,

  verify: () => void,
  manage: (id: number, tab: ManagementTab) => void,
) {
  const { progress, clear } = useScrapeProgress();
  const [busy, setBusy] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [choice, setChoice] = useState<
    (SingleTarget & { candidates: ScrapeCandidate[]; path?: string }) | null
  >(null);
  const [replace, setReplace] = useState<Target | null>(null);
  const active = useRef(false);
  const current = useRef(id);
  current.current = id;

  const run = useCallback(
    async (target: Target, backup = false) => {
      if (active.current || id === null || id !== current.current) return;
      if ("ids" in target && !target.ids?.length) {
        toast.info("所选影片中没有可刮削的番号");
        return;
      }
      active.current = true;
      setBusy(true);
      let needsRefresh = true;
      const jobs = { label: "查看任务", onClick: () => manage(id, "jobs") };
      const verification = { label: "去验证", onClick: verify };
      try {
        if (backup) {
          setBackingUp(true);
          try {
            const snapshot = await api.createBackup();
            if (snapshot.missing) {
              toast.warning(
                "备份中有 " + snapshot.missing + " 张封面无法读取，已取消覆盖。请先检查封面。",
              );
              return;
            }
          } catch (error) {
            toast.error("备份失败，已取消覆盖", { description: String(error) });
            return;
          } finally {
            setBackingUp(false);
          }
        }
        if ("movieId" in target) {
          const { movieId, code, force, candidateUrl } = target;
          const result = await api.scrapeMovie(id, movieId, force, candidateUrl);
          if (result.candidates.length) {
            needsRefresh = false;
            const files = await api.getMovieFiles(movieId, id);
            if (current.current === id)
              setChoice({
                movieId,
                code,
                force,
                candidates: result.candidates,
                path: files[0]?.path,
              });
            else toast.info(code + " 需要选择同番号作品", { action: jobs });
            return;
          }

          const message =
            code + " · " + SOURCE_NAMES[source] + " 已更新 " + result.filled.length + " 项";
          if (result.warnings.length)
            toast.warning(message, { description: result.warnings.join(" · "), action: jobs });
          else toast.success(message);
        } else {
          const stats = target.ids
            ? await api.scrapeMovies(id, target.ids, target.force)
            : await api.scrapeLibrary(id, target.onlyMissing, target.force);
          if (!stats.total) {
            toast.info("当前范围内没有需要刮削的影片");
            return;
          }

          const status = stats.aborted
            ? "来源受限，任务已暂停"
            : stats.stopped
              ? "已停止刮削"
              : "刮削完成";
          const summary = ["成功 " + stats.succeeded + " / " + stats.total, "失败 " + stats.failed];
          if (stats.warnings) summary.push("封面异常 " + stats.warnings);
          const notify =
            stats.aborted || stats.failed || stats.warnings
              ? toast.warning
              : stats.stopped
                ? toast.info
                : toast.success;
          notify(status + " · " + summary.join(" · "), {
            description: stats.needs_verification
              ? "请完成 JavLibrary 验证后再到任务中心继续"
              : stats.aborted
                ? stats.errors[stats.errors.length - 1]
                : undefined,
            action: stats.needs_verification ? verification : jobs,
            duration: stats.needs_verification ? 15000 : 8000,
          });
        }
      } catch (error) {
        const failure = scrapeFailure(error);
        toast.error(failure.message, {
          duration: 12000,
          action: failure.needs_verification ? verification : jobs,
        });
      } finally {
        try {
          if (needsRefresh) await refresh();
        } finally {
          active.current = false;
          setBusy(false);
          clear();
        }
      }
    },
    [id, source, verify, refresh, manage, clear],
  );

  const request = useCallback(
    (target: Target) => {
      if (target.force) setReplace(target);
      else void run(target);
    },
    [run],
  );
  const confirm = (backup: boolean) => {
    setReplace(null);
    if (replace) void run(replace, backup);
  };
  const choose = (candidate: ScrapeCandidate) => {
    setChoice(null);
    if (choice) void run({ ...choice, candidateUrl: candidate.url });
  };
  const cancel = () =>
    void api
      .cancelScrapeBatch()
      .catch((error) => toast.error("停止刮削失败", { description: String(error) }));
  return {
    replace,
    confirm,
    setReplace,
    choice,
    setChoice,
    choose,
    busy,
    backingUp,
    request,
    cancel,
    progress,
  };
}
