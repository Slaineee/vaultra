import {
  Children,
  cloneElement,
  isValidElement,
  useContext,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from "react";
import * as SelectParts from "@ui-sdk/react/select";
import { Check, ChevronDown } from "lucide-react";
import {
  GlassPopupAnchor,
  GlassPopupContext,
  GlassPopupSurface,
  useGlassPopup,
} from "@/components/liquid-glass/glass-popup";
import { useAppearance } from "@/hooks/use-motion-mode";
import { cn } from "@/lib/utils";

type SelectProps = {
  children: ReactNode;
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
};

/**
 * GlassSelect's public popup parts preserve the app's external field labels,
 * descriptions and dense filter rows. UI SDK manages the list and its focus
 * inside the enclosing dialog, including in solid mode.
 */
export function Select({ children, value, onValueChange, disabled }: SelectProps) {
  const { material, reduced } = useAppearance();
  const glass = material === "liquid" && !reduced;
  // Recreate the popup's canvas state on every return from the solid preview.
  // The SDK field, its current value and its keyboard focus stay mounted.
  const popup = useGlassPopup({ matchWidth: glass, opening: "grow" });
  return (
    <GlassPopupContext.Provider value={glass ? popup : null}>
      <SelectParts.Select<string>
        value={value === "" ? null : value}
        disabled={disabled}
        onValueChange={(next) => {
          if (next !== null) onValueChange(next);
        }}
      >
        {children}
      </SelectParts.Select>
    </GlassPopupContext.Provider>
  );
}

type TriggerProps = Omit<
  ComponentProps<typeof SelectParts.SelectTrigger>,
  "children" | "className" | "render"
> & {
  children: ReactNode;
  className?: string;
  size?: "sm" | "default";
};

export function SelectTrigger({ children, className, size = "default", ...props }: TriggerProps) {
  const popup = useContext(GlassPopupContext);
  return (
    <SelectParts.SelectTrigger
      data-slot="select-trigger"
      data-glass-host={popup ? "" : undefined}
      data-glass-fill={popup ? "" : undefined}
      data-size={size}
      className={cn("popup-control popup-select", className)}
      {...props}
    >
      {popup && <GlassPopupAnchor popup={popup} />}
      {children}
      <ChevronDown aria-hidden />
    </SelectParts.SelectTrigger>
  );
}

export function SelectValue(props: ComponentProps<typeof SelectParts.SelectValue>) {
  return <SelectParts.SelectValue data-slot="select-value" {...props} />;
}

type ContentProps = {
  children: ReactNode;
  className?: string;
  align?: "start" | "center" | "end";
  position?: "popper" | "item-aligned";
};

export function SelectContent({ children, className, align = "center", position }: ContentProps) {
  const popup = useContext(GlassPopupContext);
  return (
    <SelectParts.SelectContent
      data-slot="select-content"
      data-glass-popup={popup ? "" : undefined}
      data-glass-skip=""
      className={cn("menu-surface", className)}
      align={align}
      alignItemWithTrigger={position === "item-aligned"}
      sideOffset={12}
    >
      {popup && <GlassPopupSurface popup={popup} />}
      <SelectParts.SelectList className="popup-list">{children}</SelectParts.SelectList>
    </SelectParts.SelectContent>
  );
}

export function SelectGroup({ children }: { children: ReactNode }) {
  return (
    <SelectParts.SelectGroup data-slot="select-group">
      {Children.map(children, (item, index) =>
        isValidElement<{ style?: CSSProperties }>(item)
          ? cloneElement(item, {
              style: { "--glass-i": index, ...item.props.style } as CSSProperties,
            })
          : item,
      )}
    </SelectParts.SelectGroup>
  );
}

type ItemProps = {
  value: string;
  children: ReactNode;
  disabled?: boolean;
  style?: CSSProperties;
};

export function SelectItem({ children, ...props }: ItemProps) {
  return (
    <SelectParts.SelectItem
      data-slot="select-item"
      label={typeof children === "string" ? children : undefined}
      {...props}
    >
      <span
        className="min-w-0 truncate"
        title={typeof children === "string" ? children : undefined}
      >
        {children}
      </span>
      <SelectParts.SelectItemIndicator className="ml-auto shrink-0">
        <Check aria-hidden />
      </SelectParts.SelectItemIndicator>
    </SelectParts.SelectItem>
  );
}
