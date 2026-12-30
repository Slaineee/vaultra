import { useState } from "react";
import { FolderSearch, Pencil, Play, Split } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { pickVideoFile } from "@/lib/pickers";
import { api } from "@/lib/api";
import type { MovieDetail, MovieFile } from "@/lib/types";
import { SplitFileDialog } from "./FileMatch";
import { ConfirmAction } from "./ActionFeedback";

type Props = {
  libraryId: number;
  files: MovieFile[];
  detail: MovieDetail;
  disabled: boolean;
  onPlay: (file: MovieFile) => void;
  refresh: () => Promise<void>;
  onSplit: () => void;
};
export function VersionList({
  libraryId,
  files,
  detail,
  disabled,
  onPlay,
  refresh,
  onSplit,
}: Props) {
  const [edit, setEdit] = useState<number | null>(null);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [split, setSplit] = useState<MovieFile | null>(null);
  const [link, setLink] = useState<{ file: MovieFile; next: string } | null>(null);
  const locked = busy || disabled;
  const save = async (file: MovieFile, preferred: boolean) => {
    setBusy(true);
    try {
      await api.configureFile(
        libraryId,
        file.id,
        preferred ? file.version_label : label,
        preferred,
      );
      setEdit(null);
      await refresh();
      toast.success(preferred ? "已设置当前影片库的默认播放文件" : "版本名称已保存");
    } catch (error) {
      toast.error("无法更新文件", { description: String(error) });
    } finally {
      setBusy(false);
    }
  };
  const locate = async (file: MovieFile) => {
    try {
      const next = await pickVideoFile();
      if (next) setLink({ file, next });
    } catch (error) {
      toast.error("选择文件失败", { description: String(error) });
    }
  };
  const relink = async () => {
    if (!link) return;
    setBusy(true);
    try {
      await api.relinkFile(libraryId, link.file.id, link.next);
      await refresh();
      toast.success("已更新文件路径");
    } catch (error) {
      toast.error("重新定位失败", { description: String(error) });
    } finally {
      setLink(null);
      setBusy(false);
    }
  };
  return (
    <section className="file-versions">
      <h3>文件与版本 <span>{files.length}</span></h3>
      {detail.total_files > files.length && (
        <p className="mt-1 text-xs text-muted-foreground">
          该作品与其他影片库共享资料。播放偏好仅对当前影片库生效。
        </p>
      )}
      <ul className="mt-1 divide-y">
        {files.map((file, i) => (
          <li key={file.id} className="grid min-w-0 gap-2 py-3">
            <div className="flex items-start gap-3">
              <Button
                variant="secondary"
                size="icon-sm"
                disabled={locked}
                aria-label={"播放 " + file.path}
                onClick={() => onPlay(file)}
              >
                <Play strokeWidth={1.5} aria-hidden />
              </Button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate font-medium">
                    {file.version_label ||
                      (file.part ? "第 " + file.part + " 部分" : "文件 " + (i + 1))}
                  </span>
                  {file.is_primary && (
                    <Badge className="rounded-md text-xs font-normal text-primary" variant="secondary">
                      默认播放
                    </Badge>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed break-all text-muted-foreground select-text" title={file.path}>
                  {file.path}
                </p>
              </div>
            </div>
            {edit === file.id ? (
              <form
                className="flex min-w-0 items-center gap-2 pl-11"
                onSubmit={(e) => {
                  e.preventDefault();
                  void save(file, false);
                }}
              >
                <Field className="min-w-0 gap-1">
                  <FieldLabel htmlFor={"label-" + file.id} className="sr-only">
                    版本名称
                  </FieldLabel>
                  <Input
                    className="h-8"
                    id={"label-" + file.id}
                    maxLength={60}
                    value={label}
                    placeholder="例如 4K 或导演剪辑版"
                    onChange={(e) => setLabel(e.target.value)}
                  />
                </Field>
                <Button size="sm" type="submit" disabled={locked}>
                  保存
                </Button>
                <Button size="sm" variant="ghost" type="button" onClick={() => setEdit(null)}>
                  取消
                </Button>
              </form>
            ) : (
              <div className="flex flex-wrap gap-1 pl-10">
                {!file.is_primary && (
                  <Button
                    size="xs"
                    disabled={locked}
                    variant="secondary"
                    onClick={() => void save(file, true)}
                  >
                    设为默认
                  </Button>
                )}
                <Button
                  size="xs"
                  disabled={locked}
                  variant="ghost"
                  onClick={() => {
                    setEdit(file.id);
                    setLabel(file.version_label);
                  }}
                >
                  <Pencil strokeWidth={1.5} aria-hidden />
                  版本名称
                </Button>
                <Button
                  size="xs"
                  disabled={locked}
                  variant="ghost"
                  onClick={() => void locate(file)}
                >
                  <FolderSearch strokeWidth={1.5} aria-hidden />
                  重新定位
                </Button>
                {detail.total_files > 1 && (
                  <Button
                    size="xs"
                    disabled={locked}
                    variant="ghost"
                    onClick={() => setSplit(file)}
                  >
                    <Split strokeWidth={1.5} aria-hidden />
                    拆分匹配
                  </Button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {split && (
        <SplitFileDialog
          libraryId={libraryId}
          path={split.path}
          fileId={split.id}
          code={detail.local_only ? "" : detail.code}
          originalMovie={detail.id}
          busy={busy}
          onBusy={setBusy}
          onClose={() => setSplit(null)}
          onDone={async () => {
            setSplit(null);
            await refresh();
            if (files.length === 1) onSplit();
          }}
        />
      )}
      {link && (
        <ConfirmAction
          title="更新视频位置？"
          description="将当前文件记录关联到以下位置，原视频保持不变。"
          busy={busy}
          confirm="重新定位"
          onClose={() => setLink(null)}
          onConfirm={() => void relink()}
        >
          <p className="break-all select-text">{link.next}</p>
        </ConfirmAction>
      )}
    </section>
  );
}
