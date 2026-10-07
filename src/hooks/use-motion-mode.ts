import { useLayoutEffect } from "react";
import type { MotionMode } from "@/lib/types";

export function useMotionMode(mode: MotionMode) {
  useLayoutEffect(() => {
    document.documentElement.dataset.motion = mode;
  }, [mode]);
}
