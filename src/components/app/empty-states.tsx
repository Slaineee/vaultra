import {
  FolderSearch,
  HardDrive,
  Link2,
  FilePlus2,
  Plus,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export function NoLibraryState({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="flex h-full items-center justify-center px-8 text-center">
      <div className="surface-content max-w-lg rounded-xl p-8">
        <span className="mb-4 inline-flex items-center justify-center text-muted-foreground">
          <HardDrive className="size-9" aria-hidden />
        </span>
        <h1 className="font-display text-xl font-semibold tracking-tight">创建第一个影片库</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          选择存放视频的本地文件夹。Vaultra 只读视频，封面和资料保存在应用数据目录。
        </p>
        <Button className="mt-5" onClick={onCreate}>
          <Plus className="size-4" aria-hidden />
          创建影片库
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
export function LibraryErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex justify-center px-6 py-10">
      <div className="surface-content flex w-full max-w-xl flex-col items-start gap-3 rounded-xl p-6">
        <span className="inline-flex size-9 items-center justify-center rounded-full bg-destructive/15 text-destructive">
          <TriangleAlert className="size-4" strokeWidth={1.5} aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-medium">读取影片库失败</h2>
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
    <div className="empty-collection">
      <FolderSearch aria-hidden />
      <h2>{libraryName} 还没有影片</h2>
      <p>扫描影片库文件夹，或将视频文件拖入此窗口。原视频不会被移动或修改。</p>
      <div className="empty-actions">
        <Button size="sm" onClick={onScan}>
          <FolderSearch aria-hidden />
          开始扫描
        </Button>
        <Button size="sm" variant="secondary" onClick={onPickFiles}>
          <FilePlus2 aria-hidden />
          选择文件
        </Button>
        <Button size="sm" variant="ghost" onClick={onManualPath}>
          <Link2 aria-hidden />
          输入路径
        </Button>
      </div>
    </div>
  );
}
