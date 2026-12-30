import { useId, useRef, type ReactNode } from "react";
import { SegmentedControl, Slider, Switch } from "glisse";
import { Switch as RadixSwitch } from "radix-ui";
import { useAppearance } from "@/hooks/use-motion-mode";

function useInteractiveLens() {
  const { material, reduced } = useAppearance();
  return material === "liquid" && !reduced;
}

export function Segments({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: { value: string; label: ReactNode }[];
  value: string;
  onChange: (next: string) => void;
  className?: string;
}) {
  const name = useId();
  const lens = useInteractiveLens();
  const props = { "aria-label": label, value, onValueChange: onChange };
  return (
    <div className={className}>
      {lens ? (
        <SegmentedControl
          {...props}
          items={options}
          size="md"
          style={{ "--lg-tab-width": "var(--segment-width)" } as React.CSSProperties}
        />
      ) : (
        <div role="radiogroup" aria-label={label} className="flat-segments">
          {options.map((item) => (
            <label key={item.value}>
              <input
                type="radio"
                name={name}
                value={item.value}
                checked={value === item.value}
                onChange={() => onChange(item.value)}
              />
              {item.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export function LensSwitch({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const props = { "aria-label": label, checked, onCheckedChange: onChange, disabled };
  return useInteractiveLens() ? (
    <Switch {...props} />
  ) : (
    <RadixSwitch.Root {...props} className="flat-switch">
      <RadixSwitch.Thumb />
    </RadixSwitch.Root>
  );
}

export function ColumnSlider({
  min,
  max,
  value,
  onPreview,
  onCommit,
}: {
  min: number;
  max: number;
  value: number;
  onPreview: (columns: number | null) => void;
  onCommit: (columns: number) => void;
}) {
  const pending = useRef<number | null>(null);
  const preview = (next: number) => {
    if (pending.current === next) return;
    pending.current = next;
    onPreview(next);
  };
  // Both Glisse and the flat control use a native range input. Persist once
  // per gesture, including keyboard and assistive input that ends on blur.
  const finish = () => {
    if (pending.current === null) return;
    onCommit(pending.current);
    pending.current = null;
    onPreview(null);
  };
  const props = {
    "aria-label": "每行封面数量",
    "aria-valuetext": value + " 列",
    min,
    max,
    step: 1,
    value,
    disabled: min === max,
    onPointerUp: finish,
    onKeyUp: finish,
    onBlur: finish,
    onLostPointerCapture: finish,
    onPointerCancel: () => {
      pending.current = null;
      onPreview(null);
    },
  };
  return useInteractiveLens() && max > min ? (
    <Slider {...props} onValueChange={preview} />
  ) : (
    <input
      {...props}
      type="range"
      className="flat-slider"
      onChange={(event) => preview(event.currentTarget.valueAsNumber)}
    />
  );
}
