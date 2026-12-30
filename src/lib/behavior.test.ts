import { describe, it, expect } from "vitest";
import { formatScanFeedback, formatScanFailure } from "./scan-feedback";
import { coverPathFor, clampCoverColumns } from "./covers";
import { retryTargets } from "./jobs";
import type { JobItem, ScanOutcome } from "./types";

const scan: ScanOutcome = {
  complete: true,
  matched: 7,
  identified_movies: 5,
  unmatched: 1,
  files_inserted: 2,
  ignored: 3,
  excluded: 2,
  skipped_entries: 0,
  movies_created: 1,
  conflicts: 0,
};
describe("safe library operations", () => {
  it("distinguishes a partial scan and a cross-library conflict", () => {
    expect(formatScanFeedback(scan).description).toContain("待处理 1");
    expect(formatScanFeedback({ ...scan, conflicts: 4 }).description).toContain("跨库路径冲突 4");
    expect(formatScanFeedback({ ...scan, complete: false, skipped_entries: 8 })).toMatchObject({
      tone: "warning",
      showLogAction: true,
    });
    expect(formatScanFeedback({ ...scan, matched: 0, unmatched: 0, conflicts: 1 }).tone).toBe(
      "warning",
    );
    expect(formatScanFailure("offline").description).toBe("offline");
  });
  it("keeps the two cover slots independent", () => {
    const one = { cover_portrait: " ", cover_landscape: "covers/image.jpg" };
    expect(coverPathFor(one, "landscape")).toBe(one.cover_landscape);
    expect(coverPathFor(one, "portrait")).toBeNull();
    expect([NaN, 0, 3, 10, 90].map(clampCoverColumns)).toEqual([2, 2, 3, 10, 10]);
  });
  it("separates pending requests, recoverable errors and ambiguous works", () => {
    const states: JobItem["status"][] = [
      "pending",
      "success",
      "warning",
      "failed",
      "ambiguous",
      "blocked",
      "failed",
    ];
    const rows = states.map((status, i) => ({
      movie_id: i,
      code: "E-" + i,
      status,
      message: "",
      available: i !== 6,
    }));
    expect(retryTargets(rows, "failed")).toEqual([2, 3, 5]);
    expect(retryTargets(rows, "pending")).toEqual([0]);
  });
});
