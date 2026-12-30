import { FileVideo } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { GlassCard } from "@/components/liquid-glass";
import { useAppearance } from "@/hooks/use-motion-mode";
import { fade } from "@/lib/motion";

export function DropOverlay({ active }: { active: boolean }) {
  const { material, reduced } = useAppearance();
  const Notice = material === "liquid" ? GlassCard : "div";
  return (
    <AnimatePresence>
      {active && (
        <motion.div
          role="status"
          className="drop-plane"
          initial={{ backgroundColor: "rgb(8 8 10 / 0%)" }}
          animate={{ backgroundColor: "var(--surface-overlay)" }}
          exit={{ backgroundColor: "rgb(8 8 10 / 0%)" }}
          transition={reduced ? { duration: 0 } : fade}
        >
          <motion.div
            initial={reduced ? false : { scale: 0.94, y: 12 }}
            animate={{ scale: 1, y: 0 }}
            exit={reduced ? undefined : { scale: 0.96, y: 8 }}
          >
            <Notice className="drop-notice">
              <FileVideo className="size-8 text-primary" aria-hidden />
              <p className="text-base font-medium">松开以添加视频文件</p>
              <p className="text-xs text-muted-foreground">仅加入当前影片库，原视频保持不变。</p>
            </Notice>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
