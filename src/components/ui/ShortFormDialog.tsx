import type { ReactNode } from "react";
import { usePresence } from "motion/react";
import { useAppearance } from "@/hooks/use-motion-mode";
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from "@/components/liquid-glass/glass-dialog";
import { Button } from "./button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./dialog";

type FormProps = {
  open: boolean;
  title: string;
  description: string;
  submit: string;
  busy: boolean;
  valid: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: () => Promise<void>;
  children: ReactNode;
  overlay?: ReactNode;
};

/** A short, blocking form. Only a successful application action closes it,
 * so a failed folder check or rename leaves the fields ready to correct. */
export function ShortFormDialog(props: FormProps) {
  const { material } = useAppearance();
  if (material === "liquid") return <GlassForm {...props} />;
  const {
    open,
    title,
    description,
    submit,
    busy,
    valid,
    onOpenChange,
    onSubmit,
    children,
    overlay,
  } = props;
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent showCloseButton={!busy}>
        {overlay}
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          autoComplete="off"
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy && valid) void onSubmit();
          }}
        >
          {children}
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              取消
            </Button>
            <Button type="submit" disabled={busy || !valid}>
              {submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function GlassForm({
  open,
  title,
  description,
  submit,
  busy,
  valid,
  onOpenChange,
  onSubmit,
  children,
  overlay,
}: FormProps) {
  const [present, remove] = usePresence();
  return (
    <GlassDialog
      open={open && present}
      onOpenChange={(next, details) => {
        if (next || !present || busy) return;
        if (details.returnValue === "submit") {
          if (valid) void onSubmit();
        } else onOpenChange(false);
      }}
      onOpenChangeComplete={(visible) => {
        if (!visible && !present) remove?.();
      }}
    >
      <GlassDialogContent>
        {overlay}
        <GlassDialogTitle>{title}</GlassDialogTitle>
        <GlassDialogDescription className="max-h-24 overflow-y-auto [overflow-wrap:anywhere]">
          {description}
        </GlassDialogDescription>
        <form method="dialog" autoComplete="off" className="flex min-h-0 flex-col gap-4">
          <div className="grid min-h-0 gap-4 overflow-y-auto p-1">{children}</div>
          <GlassDialogFooter>
            <GlassDialogClose disabled={busy}>取消</GlassDialogClose>
            <GlassDialogClose
              type="submit"
              value="submit"
              variant="solid"
              disabled={busy || !valid}
            >
              {submit}
            </GlassDialogClose>
          </GlassDialogFooter>
        </form>
      </GlassDialogContent>
    </GlassDialog>
  );
}
