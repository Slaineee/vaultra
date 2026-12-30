import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { CheckCheck, Sparkles, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Material } from "@/components/ui/Material";
import { useAppearance } from "@/hooks/use-motion-mode";
import { duration, ease, spring } from "@/lib/motion";

type SelectionProps = {
  visible: boolean;
  count: number;
  total: number;
  disabled: boolean;
  canScrape: boolean;
  onAll: () => void;
  onClear: () => void;
  onScrape: () => void;
  onDelete: () => void;
  onExit: () => void;
};

export function SelectionBar(props: SelectionProps) {
  return <AnimatePresence>{props.visible && <SelectionActions {...props} />}</AnimatePresence>;
}

function SelectionActions({
  count,
  total,
  disabled,
  canScrape,
  onAll,
  onClear,
  onScrape,
  onDelete,
  onExit,
}: SelectionProps) {
  const { reduced } = useAppearance();
  const present = useIsPresent();
  return (
    <motion.div
      role="group"
      aria-label="批量操作"
      inert={!present}
      initial={reduced ? false : { opacity: 0, y: 22, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{
        opacity: 0,
        y: reduced ? 0 : 12,
        transition: { duration: reduced ? 0 : duration.dismiss, ease },
      }}
      transition={reduced ? { duration: 0 } : spring}
      className="selection-bar"
    >
      <Material />
      <span className="selection-count" aria-live="polite">
        已选 {count} 部
      </span>
      <Button variant="ghost" size="sm" disabled={total === 0 || count === total} onClick={onAll}>
        <CheckCheck aria-hidden />
        全选当前结果
      </Button>
      <Button variant="ghost" size="sm" disabled={!count} onClick={onClear}>
        清空选择
      </Button>
      <span className="tool-divider" />
      <Button variant="ghost" size="sm" disabled={disabled || !canScrape} onClick={onScrape}>
        <Sparkles aria-hidden />
        刮削信息
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
        disabled={disabled || !count}
        onClick={onDelete}
      >
        <Trash2 aria-hidden />
        删除
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="退出批量选择"
        title="退出批量选择 (Esc)"
        onClick={onExit}
      >
        <X aria-hidden />
      </Button>
    </motion.div>
  );
}
