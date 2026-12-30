import type { ComponentProps } from "react";
import { ChevronRight } from "lucide-react";
import { ContextMenu as Primitive } from "radix-ui";
import { GlassCard } from "@/components/liquid-glass/glass-card";
import { surfaceCard } from "@/components/liquid-glass/glass-popup";
import { usePanelDark } from "@/components/liquid-glass/glass-surface";
import { useAppearance } from "@/hooks/use-motion-mode";
import { cn } from "@/lib/utils";

export const ContextMenu = Primitive.Root;
export const ContextMenuGroup = Primitive.Group;
export const ContextMenuSub = Primitive.Sub;
export const ContextMenuSeparator = Primitive.Separator;

export function ContextMenuTrigger(props: ComponentProps<typeof Primitive.Trigger>) {
  return <Primitive.Trigger data-slot="context-menu-trigger" {...props} />;
}

/**
 * A right click has no button to expand from. Use the kit's static submenu
 * surface and let Radix keep the virtual anchor and Shift+F10 focus target.
 */
function ContextPanel({ className, children, ...props }: ComponentProps<"div">) {
  const { material } = useAppearance();
  const dark = usePanelDark();
  const classes = cn("menu-surface context-surface", className);
  const list = <div className="popup-list">{children}</div>;
  if (material === "liquid") {
    return (
      <GlassCard {...surfaceCard(dark)} data-glass-skip="" className={classes} {...props}>
        {list}
      </GlassCard>
    );
  }
  return (
    <div className={classes} {...props}>
      {list}
    </div>
  );
}

export function ContextMenuContent({
  children,
  ...props
}: ComponentProps<typeof Primitive.Content>) {
  return (
    <Primitive.Portal>
      <Primitive.Content data-slot="context-menu-content" {...props} asChild>
        <ContextPanel>{children}</ContextPanel>
      </Primitive.Content>
    </Primitive.Portal>
  );
}

export function ContextMenuSubContent({
  children,
  ...props
}: ComponentProps<typeof Primitive.SubContent>) {
  return (
    <Primitive.Portal>
      <Primitive.SubContent data-slot="context-menu-sub-content" sideOffset={8} {...props} asChild>
        <ContextPanel>{children}</ContextPanel>
      </Primitive.SubContent>
    </Primitive.Portal>
  );
}

export function ContextMenuSubTrigger({
  children,
  ...props
}: ComponentProps<typeof Primitive.SubTrigger>) {
  return (
    <Primitive.SubTrigger data-slot="context-menu-sub-trigger" {...props}>
      {children}
      <ChevronRight aria-hidden className="ml-auto" />
    </Primitive.SubTrigger>
  );
}

export function ContextMenuItem({
  variant = "default",
  ...props
}: ComponentProps<typeof Primitive.Item> & { variant?: "default" | "destructive" }) {
  return (
    <Primitive.Item
      data-slot="context-menu-item"
      data-destructive={variant === "destructive" ? "" : undefined}
      {...props}
    />
  );
}
