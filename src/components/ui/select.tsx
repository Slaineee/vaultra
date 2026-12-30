import * as SelectParts from "@ui-sdk/react/select";
import { Check, ChevronDown } from "lucide-react";
import { GlassSelect, type GlassSelectProps } from "@/components/liquid-glass/glass-select";
import { useAppearance } from "@/hooks/use-motion-mode";
import { cn } from "@/lib/utils";

type SelectProps = Pick<
  GlassSelectProps,
  "label" | "options" | "placeholder" | "disabled" | "className"
> & {
  value: string;
  onValueChange: (value: string) => void;
  hideLabel?: boolean;
};

export function Select({
  label,
  options,
  placeholder,
  disabled,
  className,
  value,
  onValueChange,
  hideLabel,
}: SelectProps) {
  const { material } = useAppearance();
  const field = cn(
    "min-w-0 [&_[data-slot=select-value]]:truncate",
    hideLabel && "[&>[data-slot=select-label]]:sr-only",
    className,
  );
  const props = {
    value: value || null,
    onValueChange: (next: string | null) => {
      if (next !== null) onValueChange(next);
    },
    disabled,
    placeholder,
  };

  if (material === "liquid") {
    return <GlassSelect {...props} label={label} options={options} className={field} />;
  }

  return (
    <SelectParts.Select<string> {...props}>
      <div className={cn("flex flex-col gap-2", field)}>
        <SelectParts.SelectLabel className="text-sm font-medium">{label}</SelectParts.SelectLabel>
        <SelectParts.SelectTrigger
          className="popup-control popup-select w-full"
          data-size="default"
        >
          <SelectParts.SelectValue />
          <ChevronDown aria-hidden />
        </SelectParts.SelectTrigger>
      </div>
      <SelectParts.SelectContent
        className="menu-surface"
        alignItemWithTrigger={false}
        sideOffset={8}
      >
        <SelectParts.SelectList className="popup-list">
          {options.map((option) => (
            <SelectParts.SelectItem
              key={option.value}
              value={option.value}
              disabled={option.disabled}
            >
              {option.label}
              <SelectParts.SelectItemIndicator className="ml-auto shrink-0">
                <Check aria-hidden />
              </SelectParts.SelectItemIndicator>
            </SelectParts.SelectItem>
          ))}
        </SelectParts.SelectList>
      </SelectParts.SelectContent>
    </SelectParts.Select>
  );
}
