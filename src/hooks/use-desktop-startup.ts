import { useEffect, useRef, useState } from "react";
import { api, isDemoMode } from "@/lib/api";

export function useDesktopStartup(contentReady: boolean) {
  const [database, setDatabase] = useState<{ error: string | null } | null>(null);
  const [shellReady, setShellReady] = useState(false);
  const windowShownRef = useRef(false);
  const [logPath, setLogPath] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    api
      .dbSelfTest()
      .then(() => {
        if (current) setDatabase({ error: null });
      })
      .catch((error) => {
        if (current) setDatabase({ error: String(error) });
      });
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    api
      .logFilePath()
      .then(setLogPath)
      .catch(() => setLogPath(null));
  }, []);

  const bootstrapReady = contentReady && database !== null;
  useEffect(() => {
    if (!bootstrapReady) {
      return;
    }
    const frame = window.requestAnimationFrame(() => setShellReady(true));
    return () => window.cancelAnimationFrame(frame);
  }, [bootstrapReady]);

  useEffect(() => {
    if (!shellReady || isDemoMode || windowShownRef.current) {
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      windowShownRef.current = true;
      void api.showMainWindow().catch(() => {});
    });
    return () => window.cancelAnimationFrame(frame);
  }, [shellReady]);

  return { dbReady: database?.error === null, dbError: database?.error, shellReady, logPath };
}
