import { ConfirmAction } from "./ActionFeedback";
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
  if (!library) return null;
  return (
    <ConfirmAction
      title="删除影片库？"
      description={
        <>
          <span className="block">{library.name}</span>
          <span className="block">{library.path}</span>
          将移除这个影片库和其中的文件记录。其他库仍在引用的资料和封面会保留。视频文件不会被删除。
        </>
      }
      busy={busy}
      confirm="删除影片库"
      danger
      onClose={() => onOpenChange(false)}
      onConfirm={onConfirm}
    />
  );
}
