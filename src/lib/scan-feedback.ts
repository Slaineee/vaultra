import type { ScanOutcome } from "./types";

export type ScanFeedbackTone = "success" | "info" | "warning" | "error";

export type ScanFeedback = {
  tone: ScanFeedbackTone;
  message: string;
  description?: string;
  showLogAction?: boolean;
};

export function formatScanFeedback(outcome: ScanOutcome): ScanFeedback {
  const processed = outcome.matched + outcome.unmatched;

  if (!outcome.complete) {
    return {
      tone: "warning",
      message:
        `扫描未完整完成：已处理 ${processed} 个视频，` +
        `跳过 ${outcome.skipped_entries} 个无法读取的条目；` +
        "为避免误删，未清理缺失记录。",
      showLogAction: true,
    };
  }

  if (processed === 0) {
    return {
      tone: "info",
      message: "扫描完成，但没有发现视频文件。",
    };
  }

  if (outcome.prune_error) {
    return {
      tone: "warning",
      message: "扫描完成，但旧的缺失文件记录未能清理，请查看日志并重试。",
      description: outcome.prune_error,
      showLogAction: true,
    };
  }

  return {
    tone: "success",
    message:
      `扫描完成：发现 ${processed} 个视频，` +
      `识别 ${outcome.identified_movies} 部影片（${outcome.matched} 个文件），` +
      `未识别 ${outcome.unmatched} 个文件，新建 ${outcome.movies_created} 部影片。`,
  };
}

export function formatScanFailure(error: unknown): ScanFeedback {
  return {
    tone: "error",
    message: "扫描失败：目录无法访问或数据库写入失败；本次未清理已有记录。",
    description: String(error),
  };
}
