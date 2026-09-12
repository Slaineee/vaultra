import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { UiSettings } from "@/lib/types";

const DEFAULT_SETTINGS: UiSettings = {
  cover_mode: "portrait",
  cover_size_portrait: 1,
  cover_size_landscape: 1,
  view_mode: "grid",
  sort_key: "added",
};

type SettingKey = keyof UiSettings;

export function useUiSettings() {
  const [settings, setSettings] = useState<UiSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);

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
    void api.setUiSetting(key, String(value)).catch(() => {
      toast.error("偏好设置保存失败");
    });
  }, []);

  return { settings, ready, update };
}
