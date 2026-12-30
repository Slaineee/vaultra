import { FileVideo } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Material } from "@/components/ui/Material";
import { useAppearance } from "@/hooks/use-motion-mode";
import { fade } from "@/lib/motion";

export function DropOverlay({ active }: { active: boolean }) {
  const { reduced } = useAppearance();
  return (
    <AnimatePresence>
      {active && (
        <motion.div
          role="status"
          className="drop-plane"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={reduced ? { duration: 0 } : fade}
        >
          <div className="drop-notice">
            <Material />
            <FileVideo className="size-8 text-primary" aria-hidden />
            <p className="text-base font-medium">松开以添加视频文件</p>
            <p className="text-xs text-muted-foreground">仅加入当前影片库，原视频保持不变。</p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
