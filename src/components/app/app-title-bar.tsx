import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, PanelLeftClose, PanelLeftOpen, Square, X } from "lucide-react";
import { isDemoMode } from "@/lib/api";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * Vaultra owns its title bar so the wordmark and Windows controls share one
 * predictable hit area. The native decorations are disabled in tauri.conf.json.
 */
export function AppTitleBar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const CollapseIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const label = collapsed ? "展开侧栏" : "收起侧栏";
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
      className="app-titlebar"
      data-tauri-drag-region
      onMouseDown={(event) => {
        // Tauri handles the first press as a native drag. Use our existing
        // toggle permission on the second press, without a second native toggle.
        if (
          event.button !== 0 ||
          event.detail !== 2 ||
          (event.target instanceof Element && event.target.closest("button"))
        )
          return;
        event.stopPropagation();
        event.preventDefault();
        runWindowAction("maximize");
      }}
    >
      <div className="brand" data-tauri-drag-region title={"Vaultra v" + __APP_VERSION__}>
        <img src="/vaultra-icon.svg" width="23" height="23" alt="" draggable={false} />
        Vaultra
      </div>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            className="rail-toggle"
            type="button"
            aria-label={label}
            aria-expanded={!collapsed}
            aria-controls="navigation"
            aria-keyshortcuts="Control+b"
            onClick={onToggle}
          >
            <CollapseIcon size={17} aria-hidden />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{label} · Ctrl+B</TooltipContent>
      </Tooltip>
      <div className="caption-buttons">
        <button
          type="button"
          className="caption-button"
          aria-label="最小化"
          title="最小化"
          onClick={() => runWindowAction("minimize")}
        >
          <Minus className="size-3.5" aria-hidden />
        </button>
        <button
          type="button"
          className="caption-button"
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
          className="caption-button close-window"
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
