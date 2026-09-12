import { useState } from "react";
import { Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type ManualPathDialogProps = {
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (paths: string[]) => Promise<void>;
};

export function ManualPathDialog({
  open,
  busy,
  onOpenChange,
  onSubmit,
}: ManualPathDialogProps) {
  const [value, setValue] = useState("");
  const paths = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>手动输入视频路径</DialogTitle>
          <DialogDescription>每行一个完整路径，支持一次添加多个文件。</DialogDescription>
        </DialogHeader>

        <form
          className="grid gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            await onSubmit(paths);
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="manual-paths">文件路径</Label>
            <Textarea
              autoFocus
              id="manual-paths"
              placeholder={"F:\\媒体\\影片\\ABC-123.mp4"}
              rows={5}
              value={value}
              onChange={(event) => setValue(event.currentTarget.value)}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button disabled={busy || paths.length === 0} type="submit">
              <Link2 className="size-4" aria-hidden />
              添加 {paths.length > 0 ? `(${paths.length})` : ""}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
