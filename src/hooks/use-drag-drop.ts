import { useEffect, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { isDemoMode } from "@/lib/api";

/** Full-window drag and drop for adding video files to the current library. */
export function useDragDrop(onDrop: (paths: string[]) => void, enabled: boolean) {
  const [isDragging, setIsDragging] = useState(false);
  const handler = useRef(onDrop);
  handler.current = onDrop;

  useEffect(() => {
    if (!enabled || isDemoMode) {
      setIsDragging(false);
      return;
    }

    let disposed = false;
    let unlisten: (() => void) | undefined;

    getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type === "over") {
          setIsDragging(true);
        } else if (event.payload.type === "leave") {
          setIsDragging(false);
        } else if (event.payload.type === "drop") {
          setIsDragging(false);
          handler.current(event.payload.paths);
        }
      })
      .then((cleanup) => {
        if (disposed) {
          cleanup();
        } else {
          unlisten = cleanup;
        }
      })
      .catch(() => {
        /* dragging simply stays unavailable when the webview call fails */
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [enabled]);

  return isDragging;
}
