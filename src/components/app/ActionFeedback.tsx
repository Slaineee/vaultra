import { useState, type ReactNode } from "react";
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
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogContent,
  DialogFooter,
} from "@/components/ui/dialog";
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from "@/components/ui/empty";
import { Field } from "@/components/ui/field";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

export function Reading({ label = "正在读取" }: { label?: string }) {
  return (
    <div className="grid gap-3 py-5" role="status">
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner aria-hidden strokeWidth={1.5} />
        {label}
      </span>
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-8 w-4/5" />
      <Skeleton className="h-8 w-2/3" />
    </div>
  );
}

export function ReadError({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <Alert variant="destructive">
      <AlertCircle strokeWidth={1.5} aria-hidden />
      <AlertDescription className="break-all">
        {message}
        {retry && (
          <Button size="sm" variant="secondary" onClick={retry}>
            重试
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}

export function Blank({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Empty className="min-h-32">
      <EmptyHeader>
        <EmptyTitle className="text-base">{title}</EmptyTitle>
        {children && <EmptyDescription>{children}</EmptyDescription>}
      </EmptyHeader>
    </Empty>
  );
}

type ConfirmProps = {
  title: string;
  description: ReactNode;
  confirm: string;
  busy?: boolean;
  danger?: boolean;
  /** Prompts over the inspector share its Radix modal and focus stack. */
  inSheet?: boolean;
  onClose: () => void;
  onConfirm: () => void;
  finalFocus?: () => HTMLElement | null;
  children?: ReactNode;
};
// Compact questions use the kit's alert layout. The caller owns the async
// action and dismisses the controlled alert only when the task is complete.
function Question({
  title,
  description,
  confirm,
  busy,
  onClose,
  onConfirm,
  finalFocus,
}: ConfirmProps) {
  const [present, remove] = usePresence();
  return (
    <GlassDialog
      alert
      open={present}
      onOpenChange={(open, details) => {
        if (open || busy || !present) return;
        if (details.returnValue === "confirm") onConfirm();
        else onClose();
      }}
      onOpenChangeComplete={(visible) => {
        if (!visible && !present) remove?.();
      }}
    >
      <GlassDialogContent finalFocus={finalFocus}>
        <GlassDialogTitle>{title}</GlassDialogTitle>
        <GlassDialogDescription className="min-h-0 overflow-y-auto [overflow-wrap:anywhere]">
          {description}
        </GlassDialogDescription>
        <GlassDialogFooter>
          <GlassDialogClose disabled={busy}>取消</GlassDialogClose>
          <GlassDialogClose disabled={busy} value="confirm" variant="solid">
            {confirm}
          </GlassDialogClose>
        </GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  );
}

export function ConfirmAction(props: ConfirmProps) {
  const { material } = useAppearance();
  if (material === "liquid" && !props.inSheet && !props.children) return <Question {...props} />;
  return <ConfirmationPanel {...props} />;
}

function ConfirmationPanel({
  title,
  description,
  confirm,
  busy = false,
  danger = false,
  onClose,
  onConfirm,
  finalFocus,
  children,
}: ConfirmProps) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent showCloseButton={!busy} finalFocus={finalFocus} className="sm:max-w-md">
        <DialogHeader className="gap-3 pr-5">
          <DialogTitle className="leading-snug">{title}</DialogTitle>
          <DialogDescription className="leading-relaxed break-words">
            {description}
          </DialogDescription>
        </DialogHeader>
        {children}
        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button variant={danger ? "destructive" : "default"} disabled={busy} onClick={onConfirm}>
            {busy && <Spinner data-icon="inline-start" aria-hidden strokeWidth={1.5} />}
            {confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
export function ConfirmReplace({
  scope,
  batch,
  source,
  onClose,
  onConfirm,
}: {
  scope: string;
  batch: boolean;
  source: string;
  onClose: () => void;
  onConfirm: (backup: boolean) => void;
}) {
  const [backup, setBackup] = useState(batch);
  return (
    <ConfirmAction
      title="重新刮削并覆盖资料？"
      confirm="确认重新刮削"
      danger
      description={source + " 将更新" + scope + "的未保护字段和封面。已保护的内容和原视频会保留。"}
      onClose={onClose}
      onConfirm={() => onConfirm(backup)}
    >
      <Field orientation="horizontal">
        <Checkbox
          label="开始前备份所有影片库和封面"
          checked={backup}
          onCheckedChange={(v) => setBackup(v === true)}
        />
      </Field>
    </ConfirmAction>
  );
}
