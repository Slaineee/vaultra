import { createContext, useContext, useRef, type ComponentProps, type RefObject } from "react";
import { ChevronRight } from "lucide-react";
import { ContextMenu as Primitive } from "radix-ui";
import { GlassCard } from "@/components/liquid-glass";
import { useAppearance } from "@/hooks/use-motion-mode";
import { cn } from "@/lib/utils";

export const ContextMenu = Primitive.Root;
export const ContextMenuGroup = Primitive.Group;
export const ContextMenuSub = Primitive.Sub;
export const ContextMenuSeparator = Primitive.Separator;

// A dialog needs a durable opener. Wait for Radix to release its focus trap
// and return to the library or movie before the new modal takes focus.
const AfterClose = createContext<RefObject<(() => void) | undefined> | null>(null);

export function ContextMenuTrigger(props: ComponentProps<typeof Primitive.Trigger>) {
  return <Primitive.Trigger data-slot="context-menu-trigger" {...props} />;
}

/**
 * A right click has no button to expand from. Use the kit's static submenu
 * surface and let Radix keep the virtual anchor and Shift+F10 focus target.
 */
function ContextPanel({ className, children, ...props }: ComponentProps<"div">) {
  const { material } = useAppearance();
  const classes = cn("menu-surface context-surface", className);
  const list = <div className="popup-list">{children}</div>;
  if (material === "liquid") {
    return (
      <GlassCard className={classes} {...props}>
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
  onCloseAutoFocus,
  ...props
}: ComponentProps<typeof Primitive.Content>) {
  const pending = useRef<(() => void) | undefined>(undefined);
  return (
    <Primitive.Portal>
      <Primitive.Content
        data-slot="context-menu-content"
        {...props}
        onCloseAutoFocus={(event) => {
          onCloseAutoFocus?.(event);
          const action = pending.current;
          pending.current = undefined;
          if (action) queueMicrotask(action);
        }}
        asChild
      >
        <ContextPanel>
          <AfterClose.Provider value={pending}>{children}</AfterClose.Provider>
        </ContextPanel>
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
  onSelectAfterClose,
  ...props
}: ComponentProps<typeof Primitive.Item> & {
  variant?: "default" | "destructive";
  onSelectAfterClose?: () => void;
}) {
  const pending = useContext(AfterClose);
  return (
    <Primitive.Item
      data-slot="context-menu-item"
      data-destructive={variant === "destructive" ? "" : undefined}
      onSelect={() => {
        if (pending) pending.current = onSelectAfterClose;
      }}
      {...props}
    />
  );
}
