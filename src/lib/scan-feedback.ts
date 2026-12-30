import type { ScanOutcome } from "./types";

export type ScanFeedbackTone = "success" | "info" | "warning" | "error";

export type ScanFeedback = {
  tone: ScanFeedbackTone;
  message: string;
  description?: string;
  showLogAction?: boolean;
};

export function formatScanFeedback(outcome: ScanOutcome): ScanFeedback {
  const notes = [];
  if (!outcome.complete) notes.push("无法读取或格式不支持 " + outcome.skipped_entries + " 项");
  if (outcome.conflicts) notes.push("跨库路径冲突 " + outcome.conflicts + " 项");
  if (outcome.excluded) notes.push("按规则排除 " + outcome.excluded + " 项");
  if (outcome.ignored) notes.push("已忽略 " + outcome.ignored + " 个文件");
  if (outcome.unmatched) notes.unshift("待处理 " + outcome.unmatched + " 个文件");
  const warning = !outcome.complete || outcome.conflicts > 0;
  return {
    tone: warning ? "warning" : outcome.matched ? "success" : "info",
    message:
      (outcome.complete ? "扫描完成" : "扫描未完成") +
      " · 已匹配 " +
      outcome.identified_movies +
      " 部，新增 " +
      outcome.movies_created +
      " 部",
    description: notes.join(" · ") || undefined,
    showLogAction: warning,
  };
}

export function formatScanFailure(error: unknown): ScanFeedback {
  return { tone: "error", message: "扫描失败，请检查目录与资料库连接", description: String(error) };
}
