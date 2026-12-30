import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { UiSettings } from "@/lib/types";

import { DEFAULT_SETTINGS } from "@/lib/preferences";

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
    void api.setUiSetting(key, value).catch(() => {
      toast.error("偏好设置保存失败");
    });
  }, []);

  const save = useCallback(async (values: Partial<UiSettings>) => {
    try {
      await api.setUiSettings(values);
      const stored = await api.getUiSettings();
      setSettings({ ...DEFAULT_SETTINGS, ...stored });
      return true;
    } catch (error) {
      toast.error(`设置保存失败：${String(error)}`);
      return false;
    }
  }, []);

  return { settings, ready, update, reload, save };
}
