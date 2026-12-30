import type { JobItem, ScrapeJob } from "./types";
export const JOB_STATES: Record<ScrapeJob["status"], string> = {
  completed: "已完成",
  running: "刮削中",
  aborted: "来源受限",
  interrupted: "意外中断",
  stopped: "已停止",
};
export const ITEM_STATES: Record<JobItem["status"], string> = {
  success: "成功",
  warning: "封面异常",
  blocked: "访问受限",
  ambiguous: "待选择",
  failed: "失败",
  pending: "未处理",
};
export function retryTargets(items: JobItem[], kind: "failed" | "pending") {
  return items
    .filter(
      (item) =>
        item.available &&
        (kind === "pending"
          ? item.status === "pending"
          : item.status === "warning" || item.status === "failed" || item.status === "blocked"),
    )
    .map((item) => item.movie_id);
}

export function taskTime(stamp: string) {
  const d = new Date(stamp.endsWith("Z") ? stamp : stamp.replace(" ", "T") + "Z");
  return Number.isNaN(+d)
    ? stamp
    : d.toLocaleString("zh-CN", {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      });
}
