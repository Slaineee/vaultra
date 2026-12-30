import { memo } from "react";
import { GlassLayer } from "@/components/liquid-glass/glass-layer";
import { useAppearance } from "@/hooks/use-motion-mode";

// A single stationary plane reads the virtual wall behind both tool rows.
// The official renderer listens to intersecting scroll containers. No live
// render loop, duplicate snapshot of the controls, or WebGL per movie.
// The permanent toolbar comes in with the page. A framed dialog asks
// the renderer for synchronous first paint, which would block startup.
const toolbarOptics = { dark: { tintColor: "#17171b" }, bendMode: "edge" } as const;
const panelOptics = { ...toolbarOptics, frame: true } as const;

export const Material = memo(function Material({ toolbar = false }: { toolbar?: boolean }) {
  const { material } = useAppearance();
  return (
    <div
      aria-hidden
      className="material-plane"
      data-glass-host={material === "liquid" ? "" : undefined}
    >
      {material === "liquid" && (
        <GlassLayer
          surface="liquid"
          swell={false}
          backdrop={toolbar ? ".library-pane" : undefined}
          except={toolbar ? ".shell-toolbar" : ".selection-bar, .drop-plane"}
          tint={toolbar ? 0.76 : 0.8}
          blur={toolbar ? 22 : 16}
          optics={toolbar ? toolbarOptics : panelOptics}
        />
      )}
    </div>
  );
});
