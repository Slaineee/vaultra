import { LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";

type LibraryLoadingOverlayProps = {
  visible: boolean;
  top: number;
};

/** A stable transition surface for the short gap between two libraries. */
export function LibraryLoadingOverlay({
  visible,
  top,
}: LibraryLoadingOverlayProps) {
  return (
    <div
      aria-hidden={!visible}
      aria-live="polite"
      className={cn(
        "absolute inset-x-0 bottom-0 z-10 flex items-center justify-center bg-background/95 transition-opacity duration-200 ease-out",
        visible ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
      )}
      style={{ top }}
    >
      <div
        className="flex items-center gap-2 text-sm text-muted-foreground"
        role="status"
      >
        <LoaderCircle
          className="size-4 animate-spin text-primary"
          strokeWidth={1.5}
          aria-hidden
        />
        正在切换影片库…
      </div>
    </div>
  );
}
