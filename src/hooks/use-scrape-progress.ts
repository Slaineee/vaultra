import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { isDemoMode } from "@/lib/api";
import type { ScrapeProgress } from "@/lib/types";

export function useScrapeProgress() {
  const [progress, setProgress] = useState<ScrapeProgress | null>(null);

  useEffect(() => {
    if (isDemoMode) {
      return;
    }

    let disposed = false;
    let unlisten: (() => void) | undefined;

    listen<ScrapeProgress>("scrape-progress", (event) => {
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
        /* progress is informational: never block scraping on it */
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const clear = useCallback(() => setProgress(null), []);

  return { progress, setProgress, clear };
}
