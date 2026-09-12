import { FolderPlus, Library as LibraryIcon, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Library } from "@/lib/types";
import { cn } from "@/lib/utils";

type AppSidebarProps = {
  libraries: Library[];
  selectedId: number | null;
  dbReady: boolean;
  onSelect: (id: number) => void;
  onCreate: () => void;
  onOpenSettings: () => void;
};

/** The sidebar only creates and switches libraries. */
export function AppSidebar({
  libraries,
  selectedId,
  dbReady,
  onSelect,
  onCreate,
  onOpenSettings,
}: AppSidebarProps) {
  return (
    <aside className="glass-navigation flex h-full w-[268px] shrink-0 flex-col border-y-0 border-l-0 border-r">
      <div className="flex items-baseline gap-2 px-5 pt-5">
        <span className="font-display text-[19px] leading-none font-semibold tracking-tight">
          Vaultra
        </span>
        <span className="text-[11px] leading-none text-muted-foreground">
          v{__APP_VERSION__}
        </span>
      </div>
      <div className="px-3 pt-4">
        <Button
          className="w-full justify-start gap-2"
          size="sm"
          variant="secondary"
          onClick={onCreate}
        >
          <FolderPlus className="size-4" aria-hidden />
          新建影片库
        </Button>
      </div>

      <div className="flex items-baseline justify-between px-5 pt-5 pb-2">
        <span className="text-[11px] font-medium text-muted-foreground">影片库</span>
        <span className="text-[11px] tabular-nums text-muted-foreground">
          {libraries.length}
        </span>
      </div>

      <ScrollArea className="min-h-0 flex-1 px-3">
        {libraries.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-3 py-3 text-[11px] leading-relaxed text-muted-foreground">
            还没有影片库。指定一个本地文件夹即可开始，Vaultra 不会修改其中的文件。
          </p>
        ) : (
          <ul className="space-y-1 pb-3">
            {libraries.map((library) => {
              const active = library.id === selectedId;
              return (
                <li key={library.id}>
                  <button
                    type="button"
                    aria-current={active ? "true" : undefined}
                    onClick={() => onSelect(library.id)}
                    className={cn(
                      "w-full rounded-lg px-3 py-2 text-left transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:outline-none",
                      active
                        ? "bg-brand-soft ring-1 ring-primary/35"
                        : "hover:bg-accent/60",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <LibraryIcon
                        className={cn(
                          "size-4 shrink-0",
                          active ? "text-primary" : "text-muted-foreground",
                        )}
                        aria-hidden
                      />
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate text-[13px]",
                          active ? "font-semibold text-foreground" : "font-medium",
                        )}
                      >
                        {library.name}
                      </span>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums",
                          active
                            ? "bg-primary/20 text-primary"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        {library.movie_count}
                      </span>
                    </span>
                    <span className="mt-1 block truncate pl-6 text-[11px] text-muted-foreground">
                      {library.path}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </ScrollArea>

      <div className="mt-auto flex items-center gap-2 border-t border-border/70 px-3 py-2.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="inline-flex items-center gap-1.5 px-2 text-[11px] text-muted-foreground">
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  dbReady ? "bg-success" : "bg-destructive",
                )}
                aria-hidden
              />
              {dbReady ? "数据库正常" : "数据库异常"}
            </span>
          </TooltipTrigger>
          <TooltipContent>
            {dbReady ? "本地数据库已就绪" : "数据库无法写入，请检查日志"}
          </TooltipContent>
        </Tooltip>
        <Button
          className="ml-auto gap-1.5"
          size="xs"
          variant="ghost"
          onClick={onOpenSettings}
        >
          <Settings2 className="size-3.5" aria-hidden />
          设置
        </Button>
      </div>
    </aside>
  );
}
