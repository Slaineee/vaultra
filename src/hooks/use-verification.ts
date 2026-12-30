import { useCallback } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useScrapeVerification } from "./use-scrape-verification";
import type { ScrapeSource, ScrapeVerificationEvent, UiSettings } from "@/lib/types";
import type { useUiSettings } from "./use-ui-settings";
export function useVerification(
  { settings, reload: reloadSettings, save: saveUiSettings }: ReturnType<typeof useUiSettings>,
  setBusyAction: (action: string | null) => void,
  setResetOpen: (open: boolean) => void,
) {
  const resetScrapeState = useCallback(async () => {
    setBusyAction("scrape-reset");
    try {
      const summary = await api.resetScrapeState();
      const parts = [
        summary.credential_cleared ? "验证凭证已清除" : "没有保存的凭证",
        `元数据缓存 ${summary.cache_rows} 条`,
        summary.browsing_data_cleared ? "浏览器数据已清除" : "浏览器数据清除失败",
      ];
      const toastFn = summary.browsing_data_cleared ? toast.success : toast.warning;
      toastFn(`已重置刮削状态：${parts.join(" · ")}`);
      await reloadSettings();
      setResetOpen(false);
      return true;
    } catch (error) {
      toast.error(`重置失败：${String(error)}`);
      return false;
    } finally {
      setBusyAction(null);
    }
  }, [reloadSettings]);

  /** Open the browser-check window for a source that sits behind Cloudflare. */
  const startVerification = useCallback(
    async (source: ScrapeSource = "javlibrary", options?: { resetFirst?: boolean }) => {
      if (options?.resetFirst && !(await resetScrapeState())) {
        return;
      }
      try {
        await api.openScrapeVerification(source);
      } catch (error) {
        toast.error(`无法打开验证窗口：${String(error)}`);
      }
    },
    [resetScrapeState],
  );

  /**
   * A challenge can mean two different things: no credential yet, or a saved
   * credential that the site no longer accepts. The latter must clear the stale
   * credential and browsing cache before reopening the check window.
   */
  const verifyJavLibrary = useCallback(() => {
    void startVerification("javlibrary", {
      resetFirst: settings.scrape_verified_javlibrary,
    });
  }, [settings.scrape_verified_javlibrary, startVerification]);

  const handleVerification = useCallback(
    (event: ScrapeVerificationEvent) => {
      if (event.status === "failed") {
        toast.error(`验证未通过：${event.message}`, {
          action: {
            label: "重新验证",
            onClick: () => void startVerification("javlibrary"),
          },
        });
        void reloadSettings();
        return;
      }
      if (event.status === "timeout") {
        toast.warning("还没有检测到通过验证，请在窗口中完成人机验证");
        return;
      }
      if (event.status === "ok") {
        toast.success("JavLibrary 验证已通过，现在可以刮削了");
        void reloadSettings();
      }
    },
    [reloadSettings, startVerification],
  );

  useScrapeVerification(handleVerification);
  const saveSettings = useCallback(
    async (values: Partial<UiSettings>) => {
      setBusyAction("settings-save");
      try {
        return await saveUiSettings(values);
      } finally {
        setBusyAction(null);
      }
    },
    [saveUiSettings],
  );

  const verifySettings = useCallback(
    async (values: Partial<UiSettings>) => {
      setBusyAction("scrape-verify");
      try {
        if (!(await saveUiSettings(values))) {
          return;
        }
        // Opening a new verification now awaits native browser-data cleanup.
        // Reset first when a previously saved credential needs replacing.
        if (settings.scrape_verified_javlibrary) {
          if (!(await resetScrapeState())) {
            return;
          }
        }
        await api.openScrapeVerification("javlibrary");
      } catch (error) {
        toast.error(`无法打开验证窗口：${String(error)}`);
      } finally {
        setBusyAction(null);
      }
    },
    [saveUiSettings, settings.scrape_verified_javlibrary, resetScrapeState],
  );

  return { saveSettings, verifySettings, resetScrapeState, verifyJavLibrary };
}
