import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogHeader,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Field, FieldLabel, FieldGroup } from "@/components/ui/field";
import { api } from "@/lib/api";
import type { MovieDetail } from "@/lib/types";
import { ReadError } from "./ActionFeedback";

const fields = {
  title: "标题",
  actors: "演员",
  director: "导演",
  maker: "制作商",
  studio: "发行商",
  series: "系列",
  category: "类别",
  release_date: "发行日期",
  duration: "时长",
  cover_portrait: "竖版封面",
  cover_landscape: "横版封面",
};
export function ProtectionDialog({
  detail,
  refresh,
  onClose,
}: {
  detail: MovieDetail;
  refresh: () => Promise<void>;
  onClose: () => void;
}) {
  const [locks, setLocks] = useState(detail.locked_fields);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    try {
      setBusy(true);
      await api.setMovieLocks(detail.id, locks);
      await refresh();
      onClose();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>刮削保护</DialogTitle>
          <DialogDescription className="leading-relaxed">
            勾选后，即使重新刮削也不会覆盖这些字段。手动修改的资料和上传的封面会自动受到保护。
          </DialogDescription>
        </DialogHeader>
        <FieldGroup className="grid grid-cols-3 gap-4 py-2">
          {Object.entries(fields).map(([key, label]) => (
            <Field orientation="horizontal" key={key} className="gap-2">
              <Checkbox
                id={"protected-" + key}
                disabled={busy}
                checked={locks.includes(key)}
                onCheckedChange={(v) =>
                  setLocks((prev) => (v === true ? [...prev, key] : prev.filter((k) => k !== key)))
                }
              />
              <FieldLabel htmlFor={"protected-" + key}>{label}</FieldLabel>
            </Field>
          ))}
        </FieldGroup>
        {error && <ReadError message={error} />}
        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button disabled={busy} onClick={() => void save()}>
            保存保护设置
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
