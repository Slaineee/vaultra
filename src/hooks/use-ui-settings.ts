import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { UiSettings } from "@/lib/types";

const DEFAULT_SETTINGS: UiSettings = {
  cover_mode: "portrait",
  cover_columns_portrait: 6,
  cover_columns_landscape: 3,
  view_mode: "grid",
  sort_key: "added",
  motion_mode: "system",
  scrape_source: "javbus",
  scrape_base_javbus: "https://www.javbus.com",
  scrape_base_javlibrary: "https://www.javlibrary.com",
  scrape_cookie_javlibrary: "",
  scrape_cookie_javlibrary_at: 0,
  scrape_proxy: "",
  scrape_cache_days: 7,
  scrape_delay_ms: 1200,
  scrape_timeout_secs: 20,
};

type SettingKey = keyof UiSettings;

export function useUiSettings() {
  const [settings, setSettings] = useState<UiSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);

  /** Re-read the stored settings (used after the verification window runs). */
  const reload = useCallback(async () => {
    try {
      const stored = await api.getUiSettings();
      setSettings({ ...DEFAULT_SETTINGS, ...stored });
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    api
      .getUiSettings()
      .then((stored) => {
        if (!disposed) {
          setSettings({ ...DEFAULT_SETTINGS, ...stored });
        }
      })
      .catch(() => {
        /* fall back to defaults: preferences must never block the app */
      })
      .finally(() => {
        if (!disposed) {
          setReady(true);
        }
      });
    return () => {
      disposed = true;
    };
  }, []);

  const update = useCallback(<K extends SettingKey>(key: K, value: UiSettings[K]) => {
    setSettings((previous) => ({ ...previous, [key]: value }));
    // The backend stores booleans as "0"/"1".
    const encoded = typeof value === "boolean" ? (value ? "1" : "0") : String(value);
    void api.setUiSetting(key, encoded).catch(() => {
      toast.error("偏好设置保存失败");
    });
  }, []);

  return { settings, ready, update, reload };
}
