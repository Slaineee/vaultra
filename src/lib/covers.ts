import { convertFileSrc } from "@tauri-apps/api/core";
import type { CoverMode, MovieSummary } from "./types";

type CoverModeSpec = {
  label: string;
  /** width / height, used to derive row heights from the chosen card width. */
  aspect: number;
  aspectClass: string;
  /** Card widths the stepped size control stops on. */
  presets: readonly number[];
  field: "cover_portrait" | "cover_landscape";
  kind: "portrait" | "landscape";
};

export const COVER_MODES: Record<CoverMode, CoverModeSpec> = {
  portrait: {
    label: "竖版",
    aspect: 147 / 200,
    aspectClass: "aspect-[147/200]",
    presets: [130, 170, 210, 260],
    field: "cover_portrait",
    kind: "portrait",
  },
  landscape: {
    label: "横版",
    aspect: 800 / 535,
    aspectClass: "aspect-[800/535]",
    presets: [240, 320, 420, 540],
    field: "cover_landscape",
    kind: "landscape",
  },
};

export const COVER_MODE_ORDER: CoverMode[] = ["portrait", "landscape"];
export const COVER_SIZE_LABELS = ["小", "较小", "较大", "大"] as const;

export function clampCoverSize(value: number): number {
  if (!Number.isFinite(value)) {
    return 1;
  }
  return Math.min(COVER_SIZE_LABELS.length - 1, Math.max(0, Math.round(value)));
}

export function coverPathFor(
  movie: Pick<MovieSummary, "cover_portrait" | "cover_landscape">,
  mode: CoverMode,
): string | null {
  const value = movie[COVER_MODES[mode].field];
  return value && value.trim() ? value : null;
}

/**
 * Thumbnails live next to covers in `thumbs/` and always use a `.jpg` name.
 * The backend writes the same name, including for legacy `<code>.jpg` covers.
 */
export function thumbPathFor(coverPath: string): string {
  const normalized = coverPath.replace(/\//g, "\\");
  const separator = normalized.lastIndexOf("\\");
  if (separator === -1) {
    return coverPath;
  }
  const directory = normalized.slice(0, separator);
  const fileName = normalized.slice(separator + 1);
  const stem = fileName.includes(".")
    ? fileName.slice(0, fileName.lastIndexOf("."))
    : fileName;
  return `${directory}\\thumbs\\${stem}.jpg`;
}

/**
 * Demo covers use data URIs; everything else goes through the asset protocol.
 * A revision is appended to local asset URLs after a cover is replaced so the
 * webview reloads an image whose on-disk path did not change.
 */
export function imageSrc(path: string, revision?: string | number): string {
  if (path.startsWith("data:") || path.startsWith("http")) {
    return path;
  }
  const assetUrl = convertFileSrc(path);
  if (revision === undefined || revision === "") {
    return assetUrl;
  }
  const separator = assetUrl.includes("?") ? "&" : "?";
  return `${assetUrl}${separator}v=${encodeURIComponent(String(revision))}`;
}
