import { useState } from "react";
import { ShortFormDialog } from "@/components/ui/ShortFormDialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Library } from "@/lib/types";

type RenameLibraryDialogProps = {
  library: Library;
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
  const [name, setName] = useState(library.name);

  return (
    <ShortFormDialog
      open
      title="重命名影片库"
      description={library.path}
      submit="保存"
      valid={!!name.trim()}
      onSubmit={() => onSubmit(name.trim())}
      busy={busy}
      onOpenChange={onOpenChange}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="rename-library-name">名称</Label>
        <Input
          required
          id="rename-library-name"
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
        />
      </div>
    </ShortFormDialog>
  );
}
