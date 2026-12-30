import { ConfirmAction } from "./ActionFeedback";
import type { MovieSummary } from "@/lib/types";

type DeleteMoviesDialogProps = {
  inSheet: boolean;
  movies: MovieSummary[];
  libraryName: string;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

/** Metadata and covers survive while another library still references the movie. */
export function DeleteMoviesDialog({
  inSheet,
  movies,
  libraryName,
  busy,
  onOpenChange,
  onConfirm,
}: DeleteMoviesDialogProps) {
  const single = movies.length === 1 ? movies[0] : null;
  const preview = movies
    .slice(0, 4)
    .map((movie) => movie.title?.trim() || movie.code)
    .join("、");
  const extra = movies.length > 4 ? ` 等 ${movies.length} 部` : "";

  if (!movies.length) return null;
  return (
    <ConfirmAction
      inSheet={inSheet}
      title={single ? "删除这部影片？" : `删除选中的 ${movies.length} 部影片？`}
      description={
        <>
          <span className="block">
            {single ? single.title?.trim() || single.code : `${preview}${extra}`}
          </span>
          将从「{libraryName}
          」移除以上记录。其他库仍在引用的资料和封面会保留，最后一个引用移除后才会清理。视频文件不会被删除。
        </>
      }
      busy={busy}
      confirm="删除"
      danger
      onClose={() => onOpenChange(false)}
      onConfirm={onConfirm}
    />
  );
}
