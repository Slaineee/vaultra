import {
  FolderSearch,
  HardDrive,
  Link2,
  MousePointerClick,
  Plus,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export function NoLibraryState({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="flex h-full items-center justify-center px-8">
      <div className="surface-content max-w-lg rounded-xl p-8">
        <span className="mb-4 inline-flex size-10 items-center justify-center rounded-lg bg-brand-soft text-primary">
          <HardDrive className="size-5" aria-hidden />
        </span>
        <h1 className="font-display text-xl font-semibold tracking-tight">
          先创建一个影片库
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          影片库指向一个本地文件夹。Vaultra 只读取里面的视频文件，所有封面、
          标题与标记都存在应用自己的数据目录中，不会改动你的文件。
        </p>
        <Button className="mt-5" onClick={onCreate}>
          <Plus className="size-4" aria-hidden />
          新建影片库
        </Button>
      </div>
    </div>
  );
}

/**
 * Shown when the library could not be read at all.
 *
 * It has to be distinguishable from "this library has no movies": the empty
 * state invites the user to scan the folder, which would be pointless (and
 * confusing) when the real problem is that the list never arrived.
 */
export function LibraryErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex justify-center px-6 py-10">
      <div className="surface-content flex w-full max-w-xl flex-col items-start gap-3 rounded-xl p-6">
        <span className="inline-flex size-9 items-center justify-center rounded-lg bg-destructive/15 text-destructive">
          <TriangleAlert className="size-4" strokeWidth={1.5} aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-medium">读取影片库失败</h2>
          <p className="mt-1 text-xs leading-relaxed break-words text-muted-foreground">
            {message}
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={onRetry}>
          <RefreshCw className="size-4" strokeWidth={1.5} aria-hidden />
          重新读取
        </Button>
      </div>
    </div>
  );
}

type EmptyLibraryProps = {
  libraryName: string;
  onScan: () => void;
  onPickFiles: () => void;
  onManualPath: () => void;
};

export function EmptyLibraryState({
  libraryName,
  onScan,
  onPickFiles,
  onManualPath,
}: EmptyLibraryProps) {
  return (
    <div className="flex justify-center px-6 py-10">
      <div className="surface-content w-full max-w-2xl rounded-xl p-8">
        <h2 className="font-display text-lg font-semibold tracking-tight">
          {libraryName} 还没有影片
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          三种方式任选其一，入库后这里会出现封面墙。
        </p>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-border p-4">
            <FolderSearch className="size-5 text-primary" aria-hidden />
            <p className="mt-3 text-sm font-medium">扫描文件夹</p>
            <p className="mt-1 text-xs text-muted-foreground">
              递归识别番号并批量入库
            </p>
            <Button className="mt-3 w-full" size="sm" onClick={onScan}>
              开始扫描
            </Button>
          </div>

          <div className="rounded-lg border border-border p-4">
            <MousePointerClick className="size-5 text-primary" aria-hidden />
            <p className="mt-3 text-sm font-medium">拖拽视频文件</p>
            <p className="mt-1 text-xs text-muted-foreground">
              直接把文件拖进窗口任意位置
            </p>
            <Button
              className="mt-3 w-full"
              size="sm"
              variant="secondary"
              onClick={onPickFiles}
            >
              选择文件
            </Button>
          </div>

          <div className="rounded-lg border border-border p-4">
            <Link2 className="size-5 text-primary" aria-hidden />
            <p className="mt-3 text-sm font-medium">手动添加路径</p>
            <p className="mt-1 text-xs text-muted-foreground">
              粘贴完整路径精确入库
            </p>
            <Button
              className="mt-3 w-full"
              size="sm"
              variant="secondary"
              onClick={onManualPath}
            >
              输入路径
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
