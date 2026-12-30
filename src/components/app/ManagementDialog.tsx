import { useState } from "react";
import { Archive, ClipboardList, FolderSearch, HeartPulse, Inbox } from "lucide-react";
import {
  Dialog,
  DialogHeader,
  DialogDescription,
  DialogTitle,
  DialogContent,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useResource } from "@/hooks/use-resource";
import { api } from "@/lib/api";
import type { Library, ManagementTab, MovieSummary } from "@/lib/types";
import type { AdvancedFilter } from "@/lib/filters";
import { Reading, ReadError } from "./ActionFeedback";
import { HealthPanel } from "./HealthPanel";
import { PendingPanel } from "./PendingPanel";
import { JobsPanel, type JobActions } from "./JobsPanel";
import { ScanRulesPanel } from "./ScanRulesPanel";
import { StoragePanel } from "./StoragePanel";

const tabs = [
  ["pending", "待处理", Inbox],
  ["jobs", "刮削任务", ClipboardList],
  ["health", "健康检查", HeartPulse],
  ["rules", "扫描规则", FolderSearch],
  ["storage", "迁移与备份", Archive],
] as const;

type Props = {
  library: Library;
  movies: MovieSummary[];
  initial: ManagementTab;
  onClose: () => void;
  refresh: () => Promise<void>;
  processing: boolean;
  onFilter: (filter: AdvancedFilter, missing: number[]) => void;
  jobs: JobActions;
};

export function ManagementDialog({
  library,
  movies,
  initial,
  onClose,
  refresh,
  onFilter,
  processing,
  jobs,
}: Props) {
  const [tab, select] = useState<ManagementTab>(initial);
  const [busy, setBusy] = useState(false);
  const files = useResource(library.id + ":" + processing, () => api.pendingFiles(library.id));
  const count = files.data?.filter((row) => !row.ignored).length ?? 0;
  const locked = processing || jobs.scraping || busy;
  const shared = { libraryId: library.id, busy: locked, onBusy: setBusy };
  const sync = async () => {
    await Promise.all([files.reload(), refresh()]);
  };
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
    >
      <DialogContent
        showCloseButton={!busy}
        className="flex h-[min(720px,92dvh)] flex-col gap-4 overflow-hidden px-6 pt-5 pb-0 sm:max-w-[min(940px,94vw)]"
      >
        <DialogHeader className="flex-row items-baseline gap-3 pr-10">
          <DialogTitle className="shrink-0 text-xl">资料库管理</DialogTitle>
          <DialogDescription className="truncate" title={library.path}>
            {library.name} · {library.path}
          </DialogDescription>
        </DialogHeader>
        <Tabs
          value={tab}
          onValueChange={(v) => {
            if (!busy) select(v as ManagementTab);
          }}
          className="min-h-0 flex-1 gap-0"
        >
          <TabsList variant="line" className="w-full shrink-0 justify-start gap-3 border-b p-0">
            {tabs.map(([key, label, Icon]) => (
              <TabsTrigger
                key={key}
                value={key}
                disabled={busy}
                className="flex-none px-3 after:bottom-0 after:bg-primary data-[state=active]:text-primary dark:data-[state=active]:text-primary"
              >
                <Icon aria-hidden strokeWidth={1.5} />
                {label}
                {key === "pending" && count > 0 && (
                  <span className="text-xs tabular-nums">{count}</span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="pending" className="min-h-0 overflow-hidden">
            {files.error ? (
              <ReadError message={files.error} retry={files.reload} />
            ) : files.data ? (
              <PendingPanel {...shared} items={files.data} refresh={sync} />
            ) : (
              <Reading />
            )}
          </TabsContent>
          <TabsContent value="jobs" className="min-h-0 overflow-hidden">
            <JobsPanel {...jobs} />
          </TabsContent>
          <TabsContent value="health" className="min-h-0 overflow-hidden">
            <HealthPanel
              {...shared}
              movies={movies}
              refresh={sync}
              pending={count}
              onPending={() => select("pending")}
              onFilter={onFilter}
            />
          </TabsContent>
          <TabsContent value="rules" className="min-h-0 overflow-hidden">
            <ScanRulesPanel {...shared} />
          </TabsContent>
          <TabsContent value="storage" className="min-h-0 overflow-y-auto">
            <StoragePanel library={library} disabled={locked} onBusy={setBusy} refresh={sync} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
