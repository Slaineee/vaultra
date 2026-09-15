import { useEffect, useState } from "react";
import { PencilLine } from "lucide-react";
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
import type { Library } from "@/lib/types";

type RenameLibraryDialogProps = {
  library: Library | null;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (name: string) => Promise<void>;
};

export function RenameLibraryDialog({
  library,
  busy,
  onOpenChange,
  onSubmit,
}: RenameLibraryDialogProps) {
  const [name, setName] = useState("");

  useEffect(() => {
    if (library) {
      setName(library.name);
    }
  }, [library]);

  return (
    <Dialog open={library !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>重命名影片库</DialogTitle>
          <DialogDescription>{library?.path}</DialogDescription>
        </DialogHeader>

        <form
          autoComplete="off"
          className="grid gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            await onSubmit(name.trim());
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="rename-library-name">名称</Label>
            <Input
              autoFocus
              id="rename-library-name"
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button disabled={busy || !name.trim()} type="submit">
              <PencilLine className="size-4" aria-hidden />
              保存
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
