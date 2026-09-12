import { ImageOff, ImageUp, Trash2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CoverImage } from "@/components/app/cover-image";
import { COVER_MODES } from "@/lib/covers";
import type { CoverKind } from "@/lib/types";
import { cn } from "@/lib/utils";

type CoverSlotProps = {
  kind: CoverKind;
  path: string | null;
  code: string;
  busy: boolean;
  onUpload: () => void;
  onClear: () => void;
  onExtract?: () => void;
};

export function CoverSlot({
  kind,
  path,
  code,
  busy,
  onUpload,
  onClear,
  onExtract,
}: CoverSlotProps) {
  const spec = COVER_MODES[kind];
  const previewHeight = kind === "portrait" ? 168 : 132;

  return (
    <div className="rounded-lg border border-border bg-card/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium">{spec.label}封面</span>
        <span className="text-[11px] text-muted-foreground">{spec.reference}</span>
      </div>

      <div
        className={cn(
          "mt-2 flex w-full items-center justify-center overflow-hidden rounded-md border border-border bg-muted/40",
        )}
        style={{ height: previewHeight }}
      >
        {path ? (
          <div className="h-full w-full">
            <CoverImage path={path} code={code} className="object-contain" />
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1 text-muted-foreground">
            <ImageOff className="size-5" aria-hidden />
            <span className="text-[11px]">暂无{spec.label}封面</span>
          </div>
        )}
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        <Button disabled={busy} size="xs" variant="secondary" onClick={onUpload}>
          <ImageUp className="size-3.5" aria-hidden />
          {path ? "替换" : "上传"}
        </Button>
        {onExtract ? (
          <Button disabled={busy} size="xs" variant="ghost" onClick={onExtract}>
            <Wand2 className="size-3.5" aria-hidden />
            从视频抽帧
          </Button>
        ) : null}
        {path ? (
          <Button disabled={busy} size="xs" variant="ghost" onClick={onClear}>
            <Trash2 className="size-3.5" aria-hidden />
            移除
          </Button>
        ) : null}
      </div>
    </div>
  );
}
