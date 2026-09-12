import { FolderPlus, Library as LibraryIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import type { Library } from "@/lib/types";
import { cn } from "@/lib/utils";

type AppSidebarProps = {
  libraries: Library[];
  selectedId: number | null;
  dbReady: boolean;
  onSelect: (id: number) => void;
  onCreate: () => void;
};

/** The sidebar only creates and switches libraries. */
export function AppSidebar({
  libraries,
  selectedId,
  dbReady,
  onSelect,
  onCreate,
}: AppSidebarProps) {
  return (
    <aside className="glass-navigation flex h-full w-[264px] shrink-0 flex-col gap-4 rounded-none border-y-0 border-l-0 border-r px-4 py-5">
      <div className="flex items-center gap-2.5 px-1">
        <span className="font-display grid size-8 place-items-center rounded-md bg-primary text-sm font-bold text-primary-foreground">
          V
        </span>
        <span className="font-display text-base font-semibold tracking-tight">
          Vaultra
        </span>
      </div>

      <Button className="w-full justify-start" variant="secondary" onClick={onCreate}>
        <FolderPlus className="size-4" aria-hidden />
        新建影片库
      </Button>

      <Separator />

      <div className="flex items-center justify-between px-1 text-xs font-medium text-muted-foreground">
        <span>影片库</span>
        <span className="tabular-nums">{libraries.length}</span>
      </div>

      <ScrollArea className="-mx-2 min-h-0 flex-1 px-2">
        {libraries.length === 0 ? (
          <p className="px-1 text-xs leading-relaxed text-muted-foreground">
            还没有影片库。先指向一个本地文件夹，Vaultra 只读取里面的视频。
          </p>
        ) : (
          <ul className="space-y-1 pb-2">
            {libraries.map((library) => {
              const active = library.id === selectedId;
              return (
                <li key={library.id}>
                  <button
                    type="button"
                    aria-current={active ? "true" : undefined}
                    onClick={() => onSelect(library.id)}
                    className={cn(
                      "w-full rounded-md px-3 py-2 text-left transition-colors duration-150",
                      active
                        ? "bg-brand-soft ring-1 ring-primary/40"
                        : "hover:bg-accent/70",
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
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">
                        {library.name}
                      </span>
                      <span className="text-xs tabular-nums text-muted-foreground">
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

      <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
        <span
          className={cn(
            "size-2 rounded-full",
            dbReady ? "bg-success" : "bg-destructive",
          )}
          aria-hidden
        />
        <span>{dbReady ? "数据库正常" : "数据库未就绪"}</span>
      </div>
    </aside>
  );
}
