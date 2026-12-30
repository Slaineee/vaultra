import { useState, type ReactNode } from "react";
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
import { Field, FieldLabel } from "@/components/ui/field";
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
  onClose: () => void;
  onConfirm: () => void;
  children?: ReactNode;
};
export function ConfirmAction({
  title,
  description,
  confirm,
  busy = false,
  danger = false,
  onClose,
  onConfirm,
  children,
}: ConfirmProps) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent showCloseButton={!busy} className="sm:max-w-md">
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
          id="before-replace"
          checked={backup}
          onCheckedChange={(v) => setBackup(v === true)}
        />
        <FieldLabel htmlFor="before-replace">开始前备份所有影片库和封面</FieldLabel>
      </Field>
    </ConfirmAction>
  );
}
