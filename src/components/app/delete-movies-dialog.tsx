import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { MovieSummary } from "@/lib/types";

type DeleteMoviesDialogProps = {
  open: boolean;
  movies: MovieSummary[];
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

/**
 * Deleting removes the library entry, the scraped metadata and the cover
 * images. The video file stays where it is, so the confirmation says so
 * explicitly.
 */
export function DeleteMoviesDialog({
  open,
  movies,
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>
            {single ? "删除这部影片？" : `删除选中的 ${movies.length} 部影片？`}
          </DialogTitle>
          <DialogDescription className="space-y-2">
            <span className="block text-foreground">
              {single ? (single.title?.trim() || single.code) : `${preview}${extra}`}
            </span>
            <span className="block">
              会从影片库移除记录，并删除刮削到的元数据与封面图片。
              <span className="text-foreground"> 视频文件不会被删除</span>
              ，之后仍可通过扫描重新入库。
            </span>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            disabled={busy || movies.length === 0}
            type="button"
            variant="destructive"
            onClick={onConfirm}
          >
            <Trash2 className="size-4" aria-hidden />
            删除
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
