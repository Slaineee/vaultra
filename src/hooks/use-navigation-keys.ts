import { useCallback, useEffect, useRef, useState } from "react";
import type { UiSettings } from "@/lib/types";

/** Keep the live rail state even if remembering it between launches is disabled. */
export function useNavigationKeys(
  settings: UiSettings,
  update: (key: "sidebar_collapsed", next: boolean) => void,
) {
  const searchRef = useRef<HTMLInputElement>(null);
  const [session, setSession] = useState<boolean | undefined>();
  const collapsed = session ?? (settings.remember_sidebar && settings.sidebar_collapsed);
  const toggleSidebar = useCallback(() => {
    setSession(!collapsed);
    if (settings.remember_sidebar) update("sidebar_collapsed", !collapsed);
  }, [collapsed, settings.remember_sidebar, update]);

  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        !event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.metaKey ||
        event.isComposing ||
        event.repeat
      )
        return;
      const key = event.key.toLowerCase();
      if (
        (key !== "b" && key !== "k") ||
        document.querySelector(
          '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"]',
        )
      )
        return;
      event.preventDefault();
      if (key === "b") toggleSidebar();
      else {
        searchRef.current?.focus({ preventScroll: true });
        searchRef.current?.select();
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [toggleSidebar]);

  return { searchRef, collapsed, toggleSidebar };
}
