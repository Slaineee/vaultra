import { useId, type ComponentProps } from "react";
import { CheckIcon } from "lucide-react";
import { Checkbox as Primitive } from "radix-ui";
import { Checkbox as GlassCheckbox } from "@/components/liquid-glass/controls/Checkbox";
import { cn } from "@/lib/utils";
import { useGlassControls } from "./LensControls";

type CheckboxProps = ComponentProps<typeof Primitive.Root> & { label?: string };

function Checkbox({
  label,
  checked,
  disabled,
  onCheckedChange,
  name,
  className,
  ...props
}: CheckboxProps) {
  const glass = useGlassControls();
  const fallbackId = useId();
  // The kit pairs its own label and control. Leave custom IDs, indeterminate
  // state and other Radix-only features to the conventional form control.
  if (glass && label && typeof checked === "boolean" && Object.keys(props).length === 0) {
    return (
      <div className={cn("check-field", className)} data-disabled={disabled || undefined}>
        <GlassCheckbox
          label={label}
          name={name}
          checked={checked}
          disabled={disabled}
          onChange={onCheckedChange}
          size="sm"
          theme="dark"
          color="#788594"
        />
      </div>
    );
  }

  const id = props.id ?? fallbackId;
  const control = (
    <Primitive.Root
      {...props}
      id={id}
      disabled={disabled}
      checked={checked}
      onCheckedChange={onCheckedChange}
      name={name}
      data-slot="checkbox"
      className={cn("plain-check", className)}
    >
      <Primitive.Indicator data-slot="checkbox-indicator">
        <CheckIcon className="size-3.5" />
      </Primitive.Indicator>
    </Primitive.Root>
  );
  if (!label) return control;
  return (
    <div className="check-field" data-disabled={disabled || undefined}>
      {control}
      <label htmlFor={id}>{label}</label>
    </div>
  );
}

export { Checkbox };
