import { Glass } from "glisse";
import { useAppearance } from "@/hooks/use-motion-mode";
import { cn } from "@/lib/utils";

/**
 * Decorative backplate for Radix portals and floating controls. On WebView2
 * Glisse can refract the live compositor backdrop directly. Marking the whole
 * virtual viewport as an image source would continuously poll its position
 * and require reading cross-origin asset pixels.
 */
export function Material({ className }: { className?: string }) {
  const { material } = useAppearance();
  const classes = cn("material-plane", className);
  if (material === "liquid") {
    return <Glass aria-hidden className={classes} tint="var(--glass-tint)" />;
  }
  return <div aria-hidden className={cn(classes, "material-flat")} />;
}
