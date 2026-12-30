import { useId, useState } from "react";
import { FilePlus2, FileVideo, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel, FieldDescription } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useResource } from "@/hooks/use-resource";
import { api } from "@/lib/api";
import { ReadError } from "./ActionFeedback";

type MatchProps = {
  libraryId: number;
  fileId: number;
  code: string;
  originalMovie?: number;
  onDone: () => Promise<void>;
  busy: boolean;
  onBusy: (busy: boolean) => void;
};

/** Never imply that the first same-code work is the intended match. */
export function FileMatch({
  libraryId,
  fileId,
  code,
  originalMovie,
  onDone,
  busy,
  onBusy,
}: MatchProps) {
  const prefix = useId();
  const [text, setText] = useState(code);
  const [choice, setChoice] = useState("");
  const [error, setError] = useState("");
  const value = text.trim();
  const query = useDebouncedValue(value, 200);
  const matches = useResource(query || null, () => api.findMatches(query));
  const waiting = query !== value || matches.loading;
  const options = (matches.data ?? []).filter((m) => m.id !== originalMovie);
  const canCreate = value && !waiting && !matches.error;
  const local = choice === "local";
  const existing = options.find((m) => String(m.id) === choice);
  const independent = choice === "new" || (!choice && !options.length);
  const submit = async () => {
    if (busy || (!local && (!canCreate || (!independent && !existing)))) return;
    setError("");
    onBusy(true);
    try {
      await api.assignFile(libraryId, {
        fileId,
        pending: originalMovie === undefined,
        code: value,
        existingId: existing?.id ?? null,
        localOnly: local,
      });
      toast.success(local ? "已按文件名入库" : existing ? "已关联到所选影片" : "已创建独立影片");
      await onDone();
    } catch (cause) {
      setError(String(cause));
    } finally {
      onBusy(false);
    }
  };
  return (
    <FieldGroup className="gap-3">
      <Field className="gap-2">
        <FieldLabel htmlFor={prefix + "code"}>影片番号</FieldLabel>
        <Input
          id={prefix + "code"}
          value={text}
          disabled={busy}
          maxLength={128}
          placeholder="输入番号，查找已有作品"
          onChange={(event) => {
            setText(event.target.value);
            setChoice("");
            setError("");
          }}
        />
        <FieldDescription className="text-xs">
          在所有影片库中按完整番号查找，关联后将共享资料和封面。
        </FieldDescription>
      </Field>
      {waiting && (
        <span className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
          <Spinner aria-hidden strokeWidth={1.5} />
          查找中
        </span>
      )}
      {matches.error && <ReadError message={matches.error} retry={matches.reload} />}
      <RadioGroup
        aria-label="匹配方式"
        className="gap-2.5"
        value={canCreate && independent ? "new" : choice}
        disabled={busy}
        onValueChange={setChoice}
      >
        {!waiting &&
          options.map((m) => (
            <Field orientation="horizontal" key={m.id} className="items-start">
              <RadioGroupItem id={prefix + m.id} value={String(m.id)} className="mt-0.5" />
              <FieldLabel
                htmlFor={prefix + m.id}
                className="min-w-0 cursor-pointer flex-col items-start gap-1"
              >
                <span className="flex max-w-full items-center gap-1.5">
                  <Link2
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground"
                    strokeWidth={1.5}
                  />
                  <span className="break-all">{m.title || m.code}</span>
                </span>
                <span className="break-all text-xs font-normal text-muted-foreground">
                  {[m.release_date, m.libraries].filter(Boolean).join(" · ")}
                </span>
                <span className="break-all text-xs leading-relaxed font-normal text-muted-foreground">
                  {m.sample_path}
                </span>
              </FieldLabel>
            </Field>
          ))}
        {canCreate && (
          <Field orientation="horizontal">
            <RadioGroupItem id={prefix + "new"} value="new" />
            <FieldLabel htmlFor={prefix + "new"} className="cursor-pointer">
              <FilePlus2 className="size-4" aria-hidden strokeWidth={1.5} />
              新建独立作品{options.length ? "（保留相同番号）" : ""}
            </FieldLabel>
          </Field>
        )}
        <Field orientation="horizontal">
          <RadioGroupItem id={prefix + "local"} value="local" />
          <FieldLabel htmlFor={prefix + "local"} className="cursor-pointer">
            <FileVideo className="size-4" aria-hidden strokeWidth={1.5} />
            按文件名入库，仅本地管理
          </FieldLabel>
        </Field>
      </RadioGroup>
      {error && <ReadError message={error} />}
      <div className="flex items-center gap-2">
        <Button
          disabled={busy || (!local && (!canCreate || (!existing && !independent)))}
          onClick={() => void submit()}
        >
          {busy && <Spinner data-icon="inline-start" strokeWidth={1.5} aria-hidden />}
          {local
            ? "本地入库"
            : existing
              ? "关联已有作品"
              : originalMovie
                ? "拆分为独立作品"
                : "确认入库"}
        </Button>
        {!!options.length && !choice && !waiting && (
          <span className="text-xs text-muted-foreground">请选择匹配方式</span>
        )}
      </div>
    </FieldGroup>
  );
}

export function SplitFileDialog({
  path,
  onClose,
  ...props
}: MatchProps & { path: string; onClose: () => void }) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !props.busy) onClose();
      }}
    >
      <DialogContent showCloseButton={!props.busy} className="max-h-[90dvh]">
        <div className="grid min-h-0 gap-4 overflow-y-auto -m-1 p-1">
          <DialogHeader>
            <DialogTitle>重新匹配文件</DialogTitle>
            <DialogDescription className="break-all leading-relaxed">{path}</DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            原作品继续保留其他文件和资料。拆出的文件可以独立建档，也可以关联另一部作品。
          </p>
          <FileMatch {...props} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
