import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import { isDemoMode } from "@/lib/api";
import { cn } from "@/lib/utils";

/**
 * Vaultra owns its title bar so the wordmark and Windows controls share one
 * predictable hit area. The native decorations are disabled in tauri.conf.json.
 */
export function AppTitleBar() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (isDemoMode) {
      return;
    }

    let disposed = false;
    let unlisten: (() => void) | undefined;
    const appWindow = getCurrentWindow();

    void appWindow
      .isMaximized()
      .then((value) => {
        if (!disposed) {
          setMaximized(value);
        }
      })
      .catch(() => {});
    void appWindow
      .onResized(async () => {
        const value = await appWindow.isMaximized().catch(() => false);
        if (!disposed) {
          setMaximized(value);
        }
      })
      .then((cleanup) => {
        if (disposed) {
          cleanup();
        } else {
          unlisten = cleanup;
        }
      })
      .catch(() => {});

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const runWindowAction = (action: "minimize" | "maximize" | "close") => {
    if (isDemoMode) {
      return;
    }
    const appWindow = getCurrentWindow();
    if (action === "minimize") {
      void appWindow.minimize().catch(() => {});
    } else if (action === "maximize") {
      void appWindow.toggleMaximize().catch(() => {});
    } else {
      void appWindow.close().catch(() => {});
    }
  };

  return (
    <header
      className="app-titlebar relative flex h-10 shrink-0 items-stretch overflow-hidden border-x-0 border-t-0"
      data-tauri-drag-region
      onDoubleClick={(event) => {
        if (event.target instanceof Element && event.target.closest("button")) {
          return;
        }
        runWindowAction("maximize");
      }}
    >
      <div
        className="flex min-w-0 flex-1 items-center gap-2 px-3.5"
        data-tauri-drag-region
      >
        <span
          className="font-display text-[14px] leading-none font-semibold tracking-[-0.01em]"
          data-tauri-drag-region
        >
          Vaultra
        </span>
        <span
          className="rounded-sm border border-border/60 bg-background/35 px-1.5 py-0.5 text-[9px] leading-none tabular-nums text-muted-foreground"
          data-tauri-drag-region
        >
          v{__APP_VERSION__}
        </span>
      </div>

      <div className="flex shrink-0 items-stretch">
        <button
          type="button"
          className="grid w-11 place-items-center text-muted-foreground transition-[color,background-color,transform] duration-200 ease-out hover:bg-accent/70 hover:text-foreground active:scale-95 focus-visible:bg-accent/70 focus-visible:outline-none"
          aria-label="最小化"
          title="最小化"
          onClick={() => runWindowAction("minimize")}
        >
          <Minus className="size-3.5" aria-hidden />
        </button>
        <button
          type="button"
          className="grid w-11 place-items-center text-muted-foreground transition-[color,background-color,transform] duration-200 ease-out hover:bg-accent/70 hover:text-foreground active:scale-95 focus-visible:bg-accent/70 focus-visible:outline-none"
          aria-label={maximized ? "还原" : "最大化"}
          title={maximized ? "还原" : "最大化"}
          onClick={() => runWindowAction("maximize")}
        >
          {maximized ? (
            <Copy className="size-3.5" aria-hidden />
          ) : (
            <Square className="size-3.5" aria-hidden />
          )}
        </button>
        <button
          type="button"
          className={cn(
            "grid w-11 place-items-center text-muted-foreground transition-[color,background-color,transform] duration-200 ease-out",
            "hover:bg-destructive hover:text-destructive-foreground focus-visible:bg-destructive focus-visible:text-destructive-foreground focus-visible:outline-none active:scale-95",
          )}
          aria-label="关闭"
          title="关闭"
          onClick={() => runWindowAction("close")}
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>
    </header>
  );
}
