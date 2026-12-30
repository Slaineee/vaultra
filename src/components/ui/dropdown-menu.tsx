import { Children, useContext, type ComponentProps, type ReactElement } from "react";
import { Menu, MenuContent, MenuTrigger, type MenuProps } from "@ui-sdk/react/menu";
import {
  GlassMenu,
  GlassMenuContent,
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
import { GlassPopupAnchor, GlassPopupContext } from "@/components/liquid-glass/glass-popup";
import { useAppearance } from "@/hooks/use-motion-mode";
import { cn } from "@/lib/utils";

/** Share the same grow animation and shader with every header action and list.
 * UI SDK owns the positioning, focus and key handling in both appearances. */
export function DropdownMenu({ children, ...props }: MenuProps) {
  const { material, reduced } = useAppearance();
  if (material === "liquid" && !reduced) return <GlassMenu {...props}>{children}</GlassMenu>;
  return (
    <Menu {...props}>
      <GlassPopupContext.Provider value={null}>{children}</GlassPopupContext.Provider>
    </Menu>
  );
}

/**
 * The header and inspector have different control sizes. Each standalone trigger
 * is the popup's own anchor. Inside a button group, the group provides it.
 */
export function DropdownMenuTrigger({
  asChild,
  size = "md",
  className,
  children,
  ...props
}: GlassMenuTriggerProps & { size?: "sm" | "md" | "lg" }) {
  const popup = useContext(GlassPopupContext);
  if (asChild) {
    return (
      <MenuTrigger
        data-slot="dropdown-menu-trigger"
        render={Children.only(children) as ReactElement}
        className={className}
        {...props}
      />
    );
  }
  return (
    <MenuTrigger
      data-slot="dropdown-menu-trigger"
      data-glass-host={popup ? "" : undefined}
      data-size={size}
      className={cn("popup-control popup-button", className)}
      {...props}
    >
      {popup && <GlassPopupAnchor popup={popup} />}
      <span className="inline-flex items-center gap-[inherit]">{children}</span>
    </MenuTrigger>
  );
}

export function DropdownMenuContent({ className, children, ...props }: GlassMenuContentProps) {
  const popup = useContext(GlassPopupContext);
  const classes = cn("menu-surface", className);
  if (!popup) {
    return (
      <MenuContent data-slot="dropdown-menu-content" className={classes} sideOffset={8} {...props}>
        <div className="popup-list">{children}</div>
      </MenuContent>
    );
  }
  return (
    <GlassMenuContent data-slot="dropdown-menu-content" className={classes} {...props}>
      {children}
    </GlassMenuContent>
  );
}

export function DropdownMenuItem({
  variant = "default",
  onSelect,
  ...props
}: GlassMenuItemProps & { variant?: "default" | "destructive" }) {
  return (
    <GlassMenuItem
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

export {
  GlassMenuGroup as DropdownMenuGroup,
  GlassMenuRadioGroup as DropdownMenuRadioGroup,
  GlassMenuSeparator as DropdownMenuSeparator,
};
