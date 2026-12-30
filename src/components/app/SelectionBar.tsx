import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { CheckCheck, ListX, Sparkles, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassButtonGroupText,
} from "@/components/liquid-glass";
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
  const { material, reduced } = useAppearance();
  const present = useIsPresent();
  const choices = [
    {
      name: "全选当前结果",
      icon: CheckCheck,
      disabled: total === 0 || count === total,
      action: onAll,
    },
    { name: "清空选择", icon: ListX, disabled: !count, action: onClear },
    { name: "刮削信息", icon: Sparkles, disabled: disabled || !canScrape, action: onScrape },
    { name: "删除", icon: Trash2, disabled: disabled || !count, action: onDelete },
    { name: "退出批量选择", icon: X, disabled: false, action: onExit },
  ];
  const glass = material === "liquid";
  const Group = glass ? GlassButtonGroup : "div";
  const Item = glass ? GlassButtonGroupItem : Button;
  const Count = glass ? GlassButtonGroupText : "span";
  return (
    <motion.div
      inert={!present}
      initial={reduced ? false : { y: 28 }}
      animate={{ y: 0 }}
      exit={{
        y: reduced ? 0 : 24,
        transition: { duration: reduced ? 0 : duration.dismiss, ease },
      }}
      transition={reduced ? { duration: 0 } : spring}
      className="selection-bar"
    >
      <Group
        aria-label="批量操作"
        {...(glass ? {} : { role: "group" })}
        className={glass ? "bg-surface-raised text-foreground" : "selection-plain"}
      >
        <Count className="selection-count" aria-live="polite">
          已选 {count} 部
        </Count>
        {glass && <GlassButtonGroupSeparator />}
        {choices.map(({ name, disabled, icon: Icon, action }) => (
          <Item
            key={name}
            title={Icon === X ? "退出批量选择 (Esc)" : name}
            aria-label={name}
            disabled={disabled}
            onClick={action}
            className={Icon === Trash2 ? "text-destructive" : undefined}
            {...(glass ? {} : { variant: "ghost" as const, size: "icon-sm" as const })}
          >
            <Icon aria-hidden />
          </Item>
        ))}
      </Group>
    </motion.div>
  );
}
