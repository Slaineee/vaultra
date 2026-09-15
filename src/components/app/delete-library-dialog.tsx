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
import type { Library } from "@/lib/types";

type DeleteLibraryDialogProps = {
  library: Library | null;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

export function DeleteLibraryDialog({
  library,
  busy,
  onOpenChange,
  onConfirm,
}: DeleteLibraryDialogProps) {
  return (
    <Dialog open={library !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>删除影片库“{library?.name}”？</DialogTitle>
          <DialogDescription className="space-y-2">
            <span className="block">{library?.path}</span>
            <span className="block">
              会删除影片库记录、其中影片的入库信息与封面；若影片文件只属于这个影片库，
              对应影片记录也会一并移除。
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
            disabled={busy || !library}
            type="button"
            variant="destructive"
            onClick={onConfirm}
          >
            <Trash2 className="size-4" aria-hidden />
            删除影片库
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
