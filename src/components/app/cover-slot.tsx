import { ImageUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CoverImage } from "@/components/app/cover-image";
import { COVER_MODES } from "@/lib/covers";
import type { CoverKind } from "@/lib/types";

type CoverSlotProps = {
  kind: CoverKind;
  path: string | null;
  code: string;
  busy: boolean;

  onUpload: () => void;
  onClear: () => void;
};

export function CoverSlot({
  kind,
  path,
  code,
  busy,

  onUpload,
  onClear,
}: CoverSlotProps) {
  const spec = COVER_MODES[kind];

  return (
    <div className="cover-slot">
      <div className="cover-preview" data-kind={kind}>
        <CoverImage path={path} code={code} lazy className="object-contain" />
      </div>
      <div className="cover-slot-actions">
        <span>{spec.label}封面</span>
        <Button
          aria-label={(path ? "替换" : "上传") + spec.label + "封面"}
          disabled={busy}
          size="xs"
          variant="secondary"
          onClick={onUpload}
        >
          <ImageUp className="size-3.5" aria-hidden />
          {path ? "替换" : "上传"}
        </Button>
        <Button
          aria-label={"移除" + spec.label + "封面"}
          disabled={busy || !path}
          size="xs"
          variant="ghost"
          onClick={onClear}
          className="hover:text-destructive"
          title={path ? "移除封面并删除已保存的图片" : "当前没有封面可移除"}
        >
          <Trash2 className="size-3.5" aria-hidden />
          移除
        </Button>
      </div>
    </div>
  );
}
