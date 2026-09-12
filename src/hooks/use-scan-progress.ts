import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { isDemoMode } from "@/lib/api";
import type { ScanProgress } from "@/lib/types";

export function useScanProgress() {
  const [progress, setProgress] = useState<ScanProgress | null>(null);

  useEffect(() => {
    if (isDemoMode) {
      return;
    }

    let disposed = false;
    let unlisten: (() => void) | undefined;

    listen<ScanProgress>("scan-progress", (event) => {
      setProgress(event.payload);
    })
      .then((cleanup) => {
        if (disposed) {
          cleanup();
        } else {
          unlisten = cleanup;
        }
      })
      .catch(() => {
        /* progress is decorative: a missing listener never blocks scanning */
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const clear = useCallback(() => setProgress(null), []);

  return { progress, setProgress, clear };
}
