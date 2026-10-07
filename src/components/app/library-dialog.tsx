import { useEffect, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { FolderOpen, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, isDemoMode } from "@/lib/api";
import { pickFolder } from "@/lib/pickers";

type LibraryDialogProps = {
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (name: string, path: string) => Promise<void>;
};

export function LibraryDialog({
  open,
  busy,
  onOpenChange,
  onSubmit,
}: LibraryDialogProps) {
  const [name, setName] = useState("");
  const [path, setPath] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setName("");
      setPath("");
      setDragActive(false);
      setDropError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open || isDemoMode) {
      return;
    }

    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type === "over") {
          setDragActive(true);
          setDropError(null);
          return;
        }
        if (event.payload.type === "leave") {
          setDragActive(false);
          return;
        }
        if (event.payload.type !== "drop") {
          return;
        }

        setDragActive(false);
        const paths = event.payload.paths;
        void (async () => {
          if (paths.length !== 1) {
            setDropError("一次只能拖入一个文件夹");
            return;
          }
          try {
            const folder = await api.validateLibraryFolder(paths[0]);
            if (disposed) {
              return;
            }
            setPath(folder);
            setDropError(null);
            setName((current) => {
              if (current.trim()) {
                return current;
              }
              const segments = folder.split(/[\\/]/).filter(Boolean);
              return segments[segments.length - 1] ?? "";
            });
          } catch (error) {
            if (!disposed) {
              setDropError(String(error));
            }
          }
        })();
      })
      .then((cleanup) => {
        if (disposed) {
          cleanup();
        } else {
          unlisten = cleanup;
        }
      })
      .catch(() => {
        /* Dragging remains unavailable if the webview API is unavailable. */
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="relative overflow-hidden sm:max-w-[520px]">
        {dragActive ? (
          <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-lg bg-background/92 backdrop-blur-sm">
            <div className="flex flex-col items-center gap-2 text-center">
              <span className="grid size-10 place-items-center rounded-full bg-primary/15 text-primary">
                <FolderOpen className="size-5" aria-hidden />
              </span>
              <span className="text-sm font-medium">松开以填入文件夹</span>
            </div>
          </div>
        ) : null}

        <DialogHeader>
          <DialogTitle>新建影片库</DialogTitle>
          <DialogDescription>
            指向一个本地文件夹，或直接把文件夹拖进来。Vaultra 只读取其中的视频文件，
            不会修改或移动它们。
          </DialogDescription>
        </DialogHeader>

          <form
          autoComplete="off"
          className="flex flex-col gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            await onSubmit(name.trim(), path.trim());
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="library-name">名称</Label>
            <Input
              autoFocus
              id="library-name"
              placeholder="例如：本机影片库"
              required
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="library-path">文件夹</Label>
            <div className="flex gap-2">
              <Input
                id="library-path"
                placeholder="F:\\媒体\\影片"
                required
                value={path}
                onChange={(event) => setPath(event.currentTarget.value)}
              />
              <Button
                type="button"
                variant="secondary"
                onClick={async () => {
                  const picked = await pickFolder();
                  if (picked) {
                    setPath(picked);
                    if (!name.trim()) {
                      const segments = picked.split(/[\\/]/).filter(Boolean);
                      setName(segments[segments.length - 1] ?? "");
                    }
                  }
                }}
              >
                <FolderOpen className="size-4" aria-hidden />
                浏览
              </Button>
            </div>
            {dropError ? (
              <p className="text-[11px] leading-relaxed text-destructive">{dropError}</p>
            ) : null}
          </div>

          <DialogFooter className="mt-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button disabled={busy || !name.trim() || !path.trim()} type="submit">
              <Plus className="size-4" aria-hidden />
              创建
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
