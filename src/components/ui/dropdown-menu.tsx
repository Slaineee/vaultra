import { createContext, useContext, type ComponentProps } from "react";
import { Menu, MenuContent, MenuTrigger, type MenuProps } from "@ui-sdk/react/menu";
import {
  GlassMenu,
  GlassMenuContent,
  GlassMenuTrigger,
  GlassMenuGroup,
  GlassMenuItem,
  GlassMenuLabel,
  GlassMenuRadioGroup,
  GlassMenuRadioItem,
  GlassMenuSeparator,
  type GlassMenuContentProps,
  type GlassMenuItemProps,
  type GlassMenuRadioItemProps,
  type GlassMenuTriggerProps,
} from "@/components/liquid-glass/glass-menu";
import { GlassButtonGroup, GlassButtonGroupItem } from "@/components/liquid-glass";
import {
  GlassDropdownMenu,
  GlassDropdownMenuTrigger,
  GlassDropdownMenuContent,
  GlassDropdownMenuItem,
  GlassDropdownMenuSeparator,
} from "@/components/liquid-glass/glass-dropdown-menu";
import { useAppearance } from "@/hooks/use-motion-mode";
import { cn } from "@/lib/utils";

// Simple actions stretch. Grouped choices use the full menu. Both share
// the same 40px toolbar anchor and keep their own built-in transitions.
const MenuKind = createContext<"plain" | "actions" | "choices">("plain");

export function DropdownMenu({ actions, ...props }: MenuProps & { actions?: boolean }) {
  const { material } = useAppearance();
  const kind = material === "solid" ? "plain" : actions ? "actions" : "choices";
  const Root = kind === "plain" ? Menu : kind === "actions" ? GlassDropdownMenu : GlassMenu;
  return (
    <MenuKind.Provider value={kind}>
      <Root {...props} />
    </MenuKind.Provider>
  );
}

export function DropdownMenuTrigger({
  iconOnly = false,
  className,
  children,
  ...props
}: Omit<GlassMenuTriggerProps, "asChild"> & { iconOnly?: boolean }) {
  const kind = useContext(MenuKind);
  if (kind === "plain") {
    return (
      <MenuTrigger
        data-slot="dropdown-menu-trigger"
        className={cn("popup-control", iconOnly && "w-10 !px-0", className)}
        {...props}
      >
        {children}
      </MenuTrigger>
    );
  }
  // The kit expands the group's tinted surface into the menu. The item
  // remains a plain button even above bright artwork.
  const Trigger = kind === "actions" ? GlassDropdownMenuTrigger : GlassMenuTrigger;
  return (
    <GlassButtonGroup
      aria-label={props["aria-label"]}
      material="tinted"
      className={cn("bg-surface-raised text-primary", className)}
    >
      <Trigger asChild data-slot="dropdown-menu-trigger" {...props}>
        <GlassButtonGroupItem className={iconOnly ? "!px-0" : undefined}>
          {children}
        </GlassButtonGroupItem>
      </Trigger>
    </GlassButtonGroup>
  );
}

export function DropdownMenuContent({ className, children, ...props }: GlassMenuContentProps) {
  const kind = useContext(MenuKind);
  const classes = cn("menu-surface", className);
  if (kind === "plain") {
    return (
      <MenuContent data-slot="dropdown-menu-content" className={classes} sideOffset={8} {...props}>
        <div className="popup-list">{children}</div>
      </MenuContent>
    );
  }
  const Content = kind === "actions" ? GlassDropdownMenuContent : GlassMenuContent;
  return (
    <Content data-slot="dropdown-menu-content" className={classes} {...props}>
      {children}
    </Content>
  );
}

export function DropdownMenuSeparator(props: ComponentProps<typeof GlassDropdownMenuSeparator>) {
  const Separator =
    useContext(MenuKind) === "actions" ? GlassDropdownMenuSeparator : GlassMenuSeparator;
  return <Separator {...props} />;
}

export function DropdownMenuItem({
  variant = "default",
  onSelect,
  ...props
}: GlassMenuItemProps & { variant?: "default" | "destructive" }) {
  const Item = useContext(MenuKind) === "actions" ? GlassDropdownMenuItem : GlassMenuItem;
  return (
    <Item
      data-slot="dropdown-menu-item"
      destructive={variant === "destructive"}
      // Native file pickers and scans track their own pending state. Let the
      // menu close on selection rather than holding it until the task settles.
      onSelect={(event: Event) => {
        onSelect?.(event);
      }}
      {...props}
    />
  );
}

export function DropdownMenuRadioItem(props: GlassMenuRadioItemProps) {
  return <GlassMenuRadioItem data-slot="dropdown-menu-radio-item" closeOnSelect {...props} />;
}

export function DropdownMenuLabel(props: ComponentProps<typeof GlassMenuLabel>) {
  return <GlassMenuLabel data-slot="dropdown-menu-label" {...props} />;
}

export { GlassMenuGroup as DropdownMenuGroup, GlassMenuRadioGroup as DropdownMenuRadioGroup };
