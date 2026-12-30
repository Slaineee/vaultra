import { createContext, useContext, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { announceGlass, getGlassEngine } from "@/components/liquid-glass/engine";
import type { MaterialMode, UiSettings } from "@/lib/types";

const reducedMotion = "(prefers-reduced-motion: reduce)";
const opaque =
  "(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)";

function useMedia(query: string) {
  const media = useMemo(() => window.matchMedia(query), [query]);
  return useSyncExternalStore(
    (notify) => {
      media.addEventListener("change", notify);
      return () => media.removeEventListener("change", notify);
    },
    () => media.matches,
  );
}

let capable: boolean | undefined;
function supportsLens() {
  if (capable !== undefined) return capable;
  // Check once, only when liquid glass was requested. Release the probe context
  // immediately. Avoid allocating refracting layers on software-only GPUs.
  try {
    const gl = document.createElement("canvas").getContext("webgl2", {
      failIfMajorPerformanceCaveat: true,
    });
    capable = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    capable = false;
  }
  return capable;
}

type Appearance = { material: MaterialMode; reduced: boolean };
export const AppearanceContext = createContext<Appearance>({ material: "solid", reduced: true });
export const useAppearance = () => useContext(AppearanceContext);

export function useMotionMode({ material_mode, motion_mode }: UiSettings): Appearance {
  const prefersReduced = useMedia(reducedMotion);
  const needsOpaque = useMedia(opaque);
  const reduced = motion_mode === "reduced" || (motion_mode === "system" && prefersReduced);
  const material =
    !needsOpaque && material_mode === "liquid" && supportsLens() ? "liquid" : "solid";

  useLayoutEffect(() => {
    const html = document.documentElement;
    html.dataset.motion = motion_mode;
    html.dataset.material = material;
    html.dataset.reduceMotion = String(reduced);
  }, [material, reduced, motion_mode]);

  useLayoutEffect(() => {
    if (material !== "liquid") return;
    // Use the kit's own scheduler, even on the empty-library page where
    // neither a scrolling toolbar nor a column slider has mounted yet.
    getGlassEngine()?.prepare(["pass"]);
    announceGlass("frame", "bend", "pass");
    if (!reduced) {
      // This starts the same singleton used by RangeSlider and Switch.
      // The kit handles a failed context in each control's fallback.
      void import("@/components/liquid-glass/controls/glass/runtime")
        .then(({ getGlassRuntime }) => getGlassRuntime())
        .catch(() => {});
    }
  }, [material, reduced]);
  return useMemo(() => ({ material, reduced }), [material, reduced]);
}
