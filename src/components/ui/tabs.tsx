import type { ComponentProps, ReactNode } from "react";
import { Tabs as Primitive } from "radix-ui";
import { GlassLens } from "@/components/liquid-glass/glass-lens";
import { cn } from "@/lib/utils";
import { LensOption, useGlassControls } from "./LensControls";

function Tabs({ className, ...props }: ComponentProps<typeof Primitive.Root>) {
  return (
    <Primitive.Root data-slot="tabs" className={cn("flex flex-col gap-2", className)} {...props} />
  );
}

function TabsList({
  items,
  value,
  disabled,
  className,
  ...props
}: Omit<ComponentProps<typeof Primitive.List>, "children"> & {
  items: { value: string; label: ReactNode }[];
  value: string;
  disabled?: boolean;
}) {
  const glass = useGlassControls();
  return (
    <Primitive.List
      data-slot="tabs-list"
      className={cn("lens-track", className)}
      data-glass-host={glass ? "" : undefined}
      {...props}
    >
      {glass && <GlassLens value={value} disabled={disabled} surface="liquid" />}
      {items.map((item) => (
        <Primitive.Trigger
          key={item.value}
          data-slot="tabs-trigger"
          value={item.value}
          disabled={disabled}
        >
          <LensOption selected={item.value === value}>{item.label}</LensOption>
        </Primitive.Trigger>
      ))}
    </Primitive.List>
  );
}

function TabsContent({ className, ...props }: ComponentProps<typeof Primitive.Content>) {
  return (
    <Primitive.Content
      data-slot="tabs-content"
      className={cn("flex-1 outline-none", className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsContent };
