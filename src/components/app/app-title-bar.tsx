import { useEffect, useState, type ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
} from "@/components/liquid-glass/glass-button-group";
import { useAppearance } from "@/hooks/use-motion-mode";
import { isDemoMode } from "@/lib/api";

// Tauri handles the initial drag. Intercept the second press so the two drag
// regions both use the existing toggleMaximize permission exactly once.
function handleCaptionPress(event: React.MouseEvent<HTMLElement>) {
  if (
    event.button !== 0 ||
    event.detail !== 2 ||
    !(event.target instanceof Element && event.target.hasAttribute("data-tauri-drag-region"))
  )
    return;
  event.stopPropagation();
  event.preventDefault();
  if (!isDemoMode)
    void getCurrentWindow()
      .toggleMaximize()
      .catch(() => {});
}

export function WindowBrand() {
  return (
    <div
      className="brand"
      data-tauri-drag-region
      onMouseDown={handleCaptionPress}
      title={"Vaultra v" + __APP_VERSION__}
    >
      <img src="/vaultra-icon.svg" width="26" height="26" alt="" draggable={false} />
      <span>Vaultra</span>
    </div>
  );
}

/** The title and unoccupied areas share the native drag region. Only explicit
 * caption targets handle a double press. Inputs and glass buttons stay interactive. */
export function AppTitleBar({ children }: { children?: ReactNode }) {
  const { material, reduced } = useAppearance();
  const glass = material === "liquid" && !reduced;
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

  useEffect(() => {
    // The outer frame belongs to the window, including portals mounted under body.
    document.documentElement.toggleAttribute("data-maximized", maximized);
    return () => document.documentElement.removeAttribute("data-maximized");
  }, [maximized]);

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

  const Item = glass ? GlassButtonGroupItem : "button";
  const controls = (
    <>
      <Item
        type="button"
        className="caption-button"
        aria-label="最小化"
        title="最小化"
        onClick={() => runWindowAction("minimize")}
      >
        <Minus aria-hidden />
      </Item>
      <Item
        type="button"
        className="caption-button"
        aria-label={maximized ? "还原" : "最大化"}
        title={maximized ? "还原" : "最大化"}
        onClick={() => runWindowAction("maximize")}
      >
        {maximized ? <Copy aria-hidden /> : <Square aria-hidden />}
      </Item>
      <Item
        type="button"
        className="caption-button close-window"
        aria-label="关闭"
        title="关闭"
        onClick={() => runWindowAction("close")}
      >
        <X aria-hidden />
      </Item>
    </>
  );

  return (
    <div
      className="app-titlebar tool-row library-row-top"
      data-tauri-drag-region
      onMouseDown={handleCaptionPress}
    >
      {children}
      {glass ? (
        <GlassButtonGroup
          size="md"
          material="tinted"
          aria-label="窗口控制"
          className="caption-buttons bg-surface-raised text-primary"
        >
          {controls}
        </GlassButtonGroup>
      ) : (
        <div role="group" aria-label="窗口控制" className="caption-buttons">
          {controls}
        </div>
      )}
    </div>
  );
}
