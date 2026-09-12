import { useState } from "react";
import { FolderOpen, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { pickFolder } from "@/lib/pickers";

type LibraryDialogProps = {
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (name: string, path: string) => Promise<void>;
};

export function LibraryDialog({
  open,
  busy,
  onOpenChange,
  onSubmit,
}: LibraryDialogProps) {
  const [name, setName] = useState("");
  const [path, setPath] = useState("");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>新建影片库</DialogTitle>
          <DialogDescription>
            指向一个本地文件夹。Vaultra 只读取其中的视频文件，不会修改或移动它们。
          </DialogDescription>
        </DialogHeader>

        <form
          className="grid gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            await onSubmit(name.trim(), path.trim());
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="library-name">名称</Label>
            <Input
              autoFocus
              id="library-name"
              placeholder="例如：本机影片库"
              required
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="library-path">文件夹</Label>
            <div className="flex gap-2">
              <Input
                id="library-path"
                placeholder="F:\\媒体\\影片"
                required
                value={path}
                onChange={(event) => setPath(event.currentTarget.value)}
              />
              <Button
                type="button"
                variant="secondary"
                onClick={async () => {
                  const picked = await pickFolder();
                  if (picked) {
                    setPath(picked);
                    if (!name.trim()) {
                      const segments = picked.split(/[\\/]/).filter(Boolean);
                      setName(segments[segments.length - 1] ?? "");
                    }
                  }
                }}
              >
                <FolderOpen className="size-4" aria-hidden />
                浏览
              </Button>
            </div>
          </div>

          <DialogFooter className="mt-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button disabled={busy || !name.trim() || !path.trim()} type="submit">
              <Plus className="size-4" aria-hidden />
              创建
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
