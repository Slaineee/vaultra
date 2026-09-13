import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { isDemoMode } from "@/lib/api";
import type { ScrapeVerificationEvent } from "@/lib/types";

/**
 * Follow the browser-check window.
 *
 * The Rust side owns the flow: it emits `opened` when the window is up and then
 * exactly one of `ok` / `failed` / `timeout`, so the UI never polls and never
 * has to guess whether the captured cookie actually works.
 */
export function useScrapeVerification(
  onEvent: (event: ScrapeVerificationEvent) => void,
) {
  useEffect(() => {
    if (isDemoMode) {
      return;
    }

    let disposed = false;
    let unlisten: (() => void) | undefined;

    listen<ScrapeVerificationEvent>("scrape-verification", (event) => {
      onEvent(event.payload);
    })
      .then((cleanup) => {
        if (disposed) {
          cleanup();
        } else {
          unlisten = cleanup;
        }
      })
      .catch(() => {
        /* the scrape failure toast still tells the user to verify */
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [onEvent]);
}
