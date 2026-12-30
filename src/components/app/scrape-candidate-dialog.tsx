import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ScrapeCandidate } from "@/lib/types";

type ScrapeCandidateDialogProps = {
  open: boolean;
  code: string;
  path?: string;
  candidates: ScrapeCandidate[];
  onOpenChange: (open: boolean) => void;
  onPick: (candidate: ScrapeCandidate) => void;
};

/**
 * Sources reuse codes across works (ANX-001 has several entries on JavBus), so
 * scraping asks which one the file belongs to instead of guessing.
 */
export function ScrapeCandidateDialog({
  open,
  code,
  path,
  candidates,
  onOpenChange,
  onPick,
}: ScrapeCandidateDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2.5rem)] overflow-y-auto sm:max-w-[580px]">
        <DialogHeader>
          <DialogTitle>选择正确的作品</DialogTitle>
          <DialogDescription>
            {candidates.length === 1
              ? "本地有多部 " + code + "，来源只找到以下作品。请核对后再选择，不匹配时可取消。"
              : code +
                " 在这个来源下对应 " +
                candidates.length +
                " 部作品，请选择与影片匹配的一部。"}
          </DialogDescription>
          {path && <p className="break-all text-xs leading-relaxed select-text">{path}</p>}
        </DialogHeader>

        <ul className="space-y-2">
          {candidates.map((candidate) => (
            <li key={candidate.url}>
              <button
                type="button"
                onClick={() => onPick(candidate)}
                className="w-full rounded-lg border border-border bg-card px-3 py-2.5 text-left transition-colors duration-150 hover:border-primary/50 hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:outline-none"
              >
                <span className="flex items-baseline gap-2">
                  <span className="font-mono text-[11px] tracking-wide text-primary">
                    {candidate.code}
                  </span>
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    {candidate.release_date ?? "日期未知"}
                  </span>
                </span>
                <span className="mt-1 block text-[13px] leading-snug">
                  {candidate.title?.trim() || "（来源没有提供标题）"}
                </span>
              </button>
            </li>
          ))}
        </ul>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
