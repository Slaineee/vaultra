import { createContext, useContext, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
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
  // immediately. A software-only or disabled GPU should still get ordinary blur.
  try {
    const gl = document.createElement("canvas").getContext("webgl2", {
      failIfMajorPerformanceCaveat: true,
    });
    capable = !!gl && CSS.supports("backdrop-filter", 'url("#lens")');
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
    needsOpaque || material_mode === "solid" || !CSS.supports("backdrop-filter", "blur(1px)")
      ? "solid"
      : material_mode === "liquid" && supportsLens()
        ? "liquid"
        : "frosted";

  useLayoutEffect(() => {
    const html = document.documentElement;
    html.dataset.motion = motion_mode;
    html.dataset.material = material;
    html.dataset.reduceMotion = String(reduced);
    html.dataset.glisseRefraction = material === "liquid" ? "on" : "off";
  }, [material, reduced, motion_mode]);
  return useMemo(() => ({ material, reduced }), [material, reduced]);
}
