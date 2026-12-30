import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type ResetScrapeDialogProps = {
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

const CLEARED = [
  "保存的验证凭证（cf_clearance）",
  "全部来源的元数据刮削缓存",
  "应用内浏览器的 cookie 与网页缓存",
];

/**
 * The reset exists because three different layers can make a source look
 * "already handled": the stored credential, the metadata cache (a cached code
 * scrapes without touching the network) and the webview's own cookie/cache
 * store. Movies, covers and video files are untouched, so the confirmation
 * says that explicitly.
 */
export function ResetScrapeDialog({ open, busy, onOpenChange, onConfirm }: ResetScrapeDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>重置刮削状态？</DialogTitle>
          <DialogDescription className="space-y-2">
            <span className="block">将清除以下应用数据</span>
            <span className="block">
              {CLEARED.map((item) => (
                <span className="block pl-4" key={item}>
                  · {item}
                </span>
              ))}
            </span>
            <span className="block text-foreground">
              已刮到的元数据、封面图片与影片文件都不受影响
            </span>
            <span className="block">
              清空后需要重新点击「验证」通过一次人机验证，才能继续用 JavLibrary
              刮削。下次刮削会重新请求数据。
            </span>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="destructive" disabled={busy} type="button" onClick={onConfirm}>
            <RotateCcw className="size-4" aria-hidden />
            重置
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
