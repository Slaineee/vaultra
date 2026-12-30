import { open } from "@tauri-apps/plugin-dialog";
import { isDemoMode } from "./api";

/** Native folder picker; demo mode returns a placeholder path instead. */
export async function pickFolder(): Promise<string | null> {
  if (isDemoMode) {
    return "F:\\演示影片库";
  }
  const selected = await open({
    directory: true,
    multiple: false,
    title: "选择视频文件夹",
  });
  return typeof selected === "string" ? selected : null;
}

export const VIDEO_EXTENSIONS = ["mp4", "mkv", "avi", "wmv", "ts", "mov", "flv", "webm", "m2ts"];

const IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "bmp"];

/** Native multi-file picker for video files. */
export async function pickVideoFiles(): Promise<string[]> {
  if (isDemoMode) {
    return ["F:\\演示影片库\\ABP-901.mp4", "F:\\演示影片库\\IPX-778.mp4"];
  }
  const selected = await open({
    multiple: true,
    title: "添加视频文件",
    filters: [{ name: "视频文件", extensions: VIDEO_EXTENSIONS }],
  });
  return Array.isArray(selected) ? selected : selected ? [selected] : [];
}

/** Native single-image picker used by the cover slots. */
export async function pickCoverImage(kind: "portrait" | "landscape"): Promise<string | null> {
  if (isDemoMode) {
    return null;
  }
  const selected = await open({
    multiple: false,
    title: kind === "portrait" ? "选择竖版封面" : "选择横版封面",
    filters: [{ name: "图片", extensions: IMAGE_EXTENSIONS }],
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickVideoFile(): Promise<string | null> {
  if (isDemoMode) return "F:\\演示影片库\\已重新定位.mp4";
  const selected = await open({
    multiple: false,
    title: "重新定位视频文件",
    filters: [{ name: "视频文件", extensions: VIDEO_EXTENSIONS }],
  });
  return typeof selected === "string" ? selected : null;
}
