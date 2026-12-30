import { useEffect, useRef, useState, type ReactNode } from "react";
import { Switch as SwitchPrimitive } from "radix-ui";
import { SegmentedControl, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { RangeSlider } from "@/components/liquid-glass/controls/RangeSlider";
import { Switch } from "@/components/liquid-glass/controls/Switch";
import { GlassLens } from "@/components/liquid-glass/glass-lens";
import { GlassTabs, type GlassTabOption } from "@/components/liquid-glass/glass-tabs";
import { useAppearance } from "@/hooks/use-motion-mode";
import { cn } from "@/lib/utils";

// The SDK follows the operating system. Vaultra can also reduce motion locally.
export function useGlassControls() {
  const { material, reduced } = useAppearance();
  return material === "liquid" && !reduced;
}

// GlassLens measures the selected option's resting highlight. Put the label in
// front of that highlight and leave its position fixed while the canvas moves.
export function LensOption({ selected, children }: { selected: boolean; children: ReactNode }) {
  return (
    <>
      {selected && <span aria-hidden data-glass-highlight="" />}
      <span className="lens-label">{children}</span>
    </>
  );
}

export function Segments({
  label,
  options,
  value,
  onChange,
  className,
  stable = false,
}: {
  label: string;
  options: GlassTabOption<string>[];
  value: string;
  onChange: (next: string) => void;
  className?: string;
  /** Keep the same focused radio when selecting a material changes this control itself. */
  stable?: boolean;
}) {
  const glass = useGlassControls();
  if (glass && !stable) {
    return (
      <GlassTabs
        aria-label={label}
        options={options}
        value={value}
        onValueChange={onChange}
        size="md"
        className={className}
      />
    );
  }

  return (
    <SegmentedControl
      aria-label={label}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
      className={cn("lens-track", className)}
      data-glass-host={glass ? "" : undefined}
    >
      {glass && <GlassLens value={value} surface="liquid" />}
      {options.map((item) => (
        <SegmentedControlItem key={item.value} value={item.value} aria-label={item["aria-label"]}>
          <LensOption selected={value === item.value}>
            {item.icon}
            {item.label}
          </LensOption>
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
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
  const glass = useGlassControls();
  if (glass) {
    return (
      <div className="lens-switch">
        <Switch
          theme="dark"
          color="#788594"
          label={label}
          checked={checked}
          disabled={disabled}
          onChange={onChange}
        />
      </div>
    );
  }

  return (
    <SwitchPrimitive.Root
      className="plain-switch"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onCheckedChange={onChange}
    >
      <SwitchPrimitive.Thumb />
    </SwitchPrimitive.Root>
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
  const glass = useGlassControls();
  const pointer = useRef<number | null>(null);
  const keyboard = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<number | null>(null);
  const [draft, setDraft] = useState<number | null>(null);
  const [generation, setGeneration] = useState(0);
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n)));
  const current = clamp(draft ?? value);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      if (pending.current !== null) onPreview(null);
    },
    [onPreview],
  );

  // RangeSlider owns its springs, pointer capture and keyboard handling. Only
  // the costly grid reflow is coalesced. The readout tracks every input step.
  const preview = (next: number) => {
    if (pointer.current === null && !keyboard.current) {
      // Accessibility adjustments can arrive without a key or pointer sequence.
      onCommit(clamp(next));
      return;
    }
    if (pending.current === next) return;
    pending.current = next;
    setDraft(next);
    if (timer.current !== undefined) return;
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      onPreview(pending.current);
    }, 70);
  };

  const finish = (commit: boolean) => {
    pointer.current = null;
    keyboard.current = false;
    window.clearTimeout(timer.current);
    timer.current = undefined;
    if (pending.current === null) return;
    if (commit) onCommit(clamp(pending.current));
    pending.current = null;
    setDraft(null);
    onPreview(null);
  };

  return (
    <div className="column-tools" title={`每行 ${current} 列`}>
      <div
        className="column-slider"
        onPointerDownCapture={(event) => {
          if (event.button !== 0 || pointer.current !== null || min === max) return;
          event.currentTarget.dataset.pointing = "";
          pointer.current = event.pointerId;
        }}
        onPointerUp={(event) => {
          if (event.pointerId === pointer.current) finish(true);
        }}
        onPointerCancel={(event) => {
          if (event.pointerId === pointer.current) finish(false);
        }}
        onLostPointerCapture={(event) => {
          if (event.pointerId !== pointer.current) return;
          // Missing pointerup/pointercancel would leave the kit holding the lens.
          finish(false);
          setGeneration((n) => n + 1);
        }}
        onFocusCapture={(event) => {
          if (pointer.current === null) delete event.currentTarget.dataset.pointing;
        }}
        onKeyDownCapture={(event) => {
          delete event.currentTarget.dataset.pointing;
          keyboard.current = true;
        }}
        onKeyUp={() => {
          if (pointer.current === null) finish(true);
        }}
        onBlur={(event) => {
          delete event.currentTarget.dataset.pointing;
          if (pointer.current === null) finish(true);
        }}
      >
        {glass && min < max ? (
          <RangeSlider
            key={generation}
            label="每行封面数量"
            theme="dark"
            size="sm"
            color="#d1d2d6"
            lensScale={0.72}
            showValue={false}
            min={min}
            max={max}
            step={1}
            value={current}
            onChange={preview}
          />
        ) : (
          <input
            type="range"
            aria-label="每行封面数量"
            aria-valuetext={current + " 列"}
            min={min}
            max={max}
            step={1}
            value={current}
            disabled={min === max}
            onChange={(event) => preview(event.currentTarget.valueAsNumber)}
            onPointerDown={(event) => {
              if (event.button === 0) event.currentTarget.setPointerCapture(event.pointerId);
            }}
          />
        )}
      </div>
      <output aria-hidden>{current} 列</output>
    </div>
  );
}
