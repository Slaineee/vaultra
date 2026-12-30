import { useState } from "react";
import { Archive, FolderOpen, FolderSync, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogContent,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { api, isDemoMode } from "@/lib/api";
import type { Library, Snapshot, Relocation } from "@/lib/types";
import { pickFolder } from "@/lib/pickers";
import { useResource } from "@/hooks/use-resource";
import { Blank, ConfirmAction, ReadError, Reading } from "./ActionFeedback";

type Props = {
  library?: Library;
  disabled: boolean;
  onBusy: (v: boolean) => void;
  refresh?: () => Promise<void>;
};
function stamp(row: Snapshot) {
  return new Date(row.created_at * 1000).toLocaleString("zh-CN", { hour12: false });
}
export function StoragePanel({ library, disabled, onBusy, refresh }: Props) {
  const backups = useResource("snapshots", api.listBackups);
  const [restore, setRestore] = useState<Snapshot | null>(null);
  const [preview, setPreview] = useState<Relocation | null>(null);
  const [safety, setSafety] = useState(true);
  const [action, setAction] = useState("");
  const [error, setError] = useState("");
  const run = async (label: string, work: () => Promise<void>) => {
    if (action || disabled) return;
    setError("");
    onBusy(true);
    setAction(label);
    try {
      await work();
    } catch (cause) {
      setError(String(cause));
      setPreview(null);
      setRestore(null);
      await backups.reload();
    } finally {
      setAction("");
      onBusy(false);
    }
  };
  const create = () =>
    run("create", async () => {
      const row = await api.createBackup();
      await backups.reload();
      if (row.missing) toast.warning("备份完成，未能读取 " + row.missing + " 张封面");
      else toast.success("备份完成 · " + row.movies + " 部影片 · " + row.covers + " 张封面");
    });
  const choose = () =>
    run("preview", async () => {
      const path = await pickFolder();
      if (library && path) {
        setSafety(true);
        setPreview(await api.relocateLibrary(library.id, path));
      }
    });
  const migrate = () =>
    run("migrate", async () => {
      if (!preview || !library) return;
      if (safety) {
        const snapshot = await api.createBackup();
        await backups.reload();
        if (snapshot.missing) throw new Error("备份中有封面无法读取，已取消迁移。请检查封面。");
      }
      const info = await api.relocateLibrary(library.id, preview.destination, true);
      setPreview(null);
      toast.success("已更新 " + info.affected + " 条路径，原视频保持不变");
      await refresh?.();
    });
  const recover = () =>
    run("recover", async () => {
      if (!restore) return;
      await api.restoreBackup(restore.id);
      if (isDemoMode) {
        setRestore(null);
        toast.info("演示恢复已完成");
        await backups.reload();
        await refresh?.();
      } else window.location.reload();
    });

  return (
    <div className="flex min-w-0 flex-col gap-5 py-5 pr-2">
      {library && (
        <>
          <section>
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-base font-semibold">迁移当前影片库</h3>
              <Button
                variant="secondary"
                disabled={disabled}
                size="sm"
                onClick={() => void choose()}
              >
                {action === "preview" ? (
                  <Spinner strokeWidth={1.5} aria-hidden />
                ) : (
                  <FolderSync data-icon="inline-start" strokeWidth={1.5} aria-hidden />
                )}
                选择新根目录
              </Button>
            </div>
            <p className="mt-2 text-sm break-all select-text">{library.path}</p>
            <p className="mt-1 max-w-prose text-xs leading-relaxed text-muted-foreground">
              适用于已换盘或移动过文件夹的情况。按原目录结构更新库内路径，库外的单独文件继续使用原位置。
            </p>
          </section>
          <Separator />
        </>
      )}
      {error && <ReadError message={error} />}
      <section>
        <div className="flex items-center gap-2">
          <h3 className="mr-auto text-base font-semibold">全部影片库备份</h3>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void api.openBackupFolder().catch((e) => setError(String(e)))}
          >
            <FolderOpen data-icon="inline-start" strokeWidth={1.5} aria-hidden />
            打开备份目录
          </Button>
          <Button size="sm" disabled={disabled} onClick={() => void create()}>
            {action === "create" ? (
              <Spinner aria-hidden strokeWidth={1.5} />
            ) : (
              <Archive data-icon="inline-start" aria-hidden strokeWidth={1.5} />
            )}
            立即备份
          </Button>
        </div>
        <p className="mt-2 max-w-prose text-xs leading-relaxed text-muted-foreground">
          在 data/backups
          保存资料库、配置和封面。备份不包含原视频、代理地址、验证凭证和刮削缓存。换机时可将完整的备份子目录复制到新位置的
          data/backups。
        </p>
      </section>
      {backups.error ? (
        <ReadError message={backups.error} retry={backups.reload} />
      ) : !backups.data ? (
        <Reading />
      ) : backups.data.length ? (
        <div className="divide-y border-t">
          {backups.data.map((row) => (
            <div key={row.id} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="flex items-center gap-2 font-medium tabular-nums" title={row.id}>
                  {stamp(row)}
                  {row.automatic && <Badge variant="secondary">恢复前自动备份</Badge>}
                </p>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  {row.movies} 部影片 · {row.covers} 张封面
                  {row.missing > 0 && (
                    <span className="text-destructive"> · 缺少 {row.missing} 张</span>
                  )}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={disabled}
                onClick={() => setRestore(row)}
              >
                <RotateCcw data-icon="inline-start" strokeWidth={1.5} aria-hidden />
                恢复
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <Blank title="还没有备份">第一次整库刮削或迁移前，建议保存一份备份。</Blank>
      )}
      {restore && (
        <ConfirmAction
          title="恢复所有影片库？"
          confirm="确认恢复"
          danger
          busy={!!action}
          description={
            "将用 " +
            stamp(restore) +
            " 的 " +
            restore.movies +
            " 部影片和 " +
            restore.covers +
            " 张封面替换当前资料。" +
            (restore.missing ? "这份备份缺少 " + restore.missing + " 张封面。" : "") +
            "恢复前会自动备份当前资料。恢复后将重新加载，代理与站点验证需重新设置。"
          }
          onClose={() => setRestore(null)}
          onConfirm={() => void recover()}
        />
      )}
      {preview && (
        <ConfirmAction
          title="确认更新影片库路径？"
          confirm="更新路径"
          busy={!!action}
          description={
            "将更新 " +
            preview.affected +
            " 条库内路径。" +
            preview.external +
            " 条库外路径保持不变，视频文件不会移动。"
          }
          onClose={() => setPreview(null)}
          onConfirm={() => void migrate()}
        >
          <div className="grid gap-3">
            <p className="break-all text-foreground select-text">{preview.destination}</p>
            {preview.missing > 0 && (
              <p role="alert" className="text-destructive">
                目标目录找不到 {preview.missing}{" "}
                个文件，请确认根目录是否正确。继续后这些记录会显示为失联。
              </p>
            )}
            <Field orientation="horizontal">
              <Checkbox
                id="backup-migration"
                checked={safety}
                disabled={!!action}
                onCheckedChange={(v) => setSafety(v === true)}
              />
              <FieldLabel htmlFor="backup-migration">更新前备份所有影片库和封面</FieldLabel>
            </Field>
          </div>
        </ConfirmAction>
      )}
    </div>
  );
}

export function BackupsDialog({ onClose, disabled }: { onClose: () => void; disabled: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent
        showCloseButton={!busy}
        className="flex max-h-[90dvh] flex-col gap-0 sm:max-w-2xl"
      >
        <DialogHeader className="border-b pb-4">
          <DialogTitle>备份与恢复</DialogTitle>
          <DialogDescription>恢复将同时更新所有影片库。</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto">
          <StoragePanel disabled={disabled || busy} onBusy={setBusy} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
