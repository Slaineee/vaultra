import { useState } from "react";
import { ShortFormDialog } from "@/components/ui/ShortFormDialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type ManualPathDialogProps = {
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (paths: string[]) => Promise<void>;
};

export function ManualPathDialog({ open, busy, onOpenChange, onSubmit }: ManualPathDialogProps) {
  const [value, setValue] = useState("");
  const paths = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <ShortFormDialog
      open={open}
      title="手动输入视频路径"
      description="每行一个完整路径，支持一次添加多个文件。"
      submit={paths.length ? "添加 (" + paths.length + ")" : "添加"}
      valid={paths.length > 0}
      onSubmit={() => onSubmit(paths)}
      busy={busy}
      onOpenChange={onOpenChange}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="manual-paths">文件路径</Label>
        <Textarea
          required
          id="manual-paths"
          placeholder={"F:\\媒体\\影片\\ABC-123.mp4"}
          rows={5}
          value={value}
          onChange={(event) => setValue(event.currentTarget.value)}
        />
      </div>
    </ShortFormDialog>
  );
}
