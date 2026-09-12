import { FileVideo } from "lucide-react";

export function DropOverlay({ active }: { active: boolean }) {
  if (!active) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/55 p-8 backdrop-blur-[2px]">
      <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-primary/70 bg-card/95 px-10 py-8 text-center shadow-lg">
        <FileVideo className="size-8 text-primary" aria-hidden />
        <p className="text-base font-medium">松开以添加视频文件</p>
        <p className="text-xs text-muted-foreground">
          视频文件保持只读，只会加入当前影片库
        </p>
      </div>
    </div>
  );
}
