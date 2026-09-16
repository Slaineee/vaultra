import {
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  FolderPlus,
  GripVertical,
  Library as LibraryIcon,
  PencilLine,
  Settings2,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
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
  onRename: (library: Library) => void;
  onDelete: (library: Library) => void;
  onReorder: (libraryIds: number[]) => void;
};

/** The sidebar only creates, orders and switches libraries. */
export function AppSidebar({
  libraries,
  selectedId,
  dbReady,
  onSelect,
  onCreate,
  onOpenSettings,
  onRename,
  onDelete,
  onReorder,
}: AppSidebarProps) {
  const [draggedId, setDraggedId] = useState<number | null>(null);
  const [dropTargetId, setDropTargetId] = useState<number | null>(null);
  const dragSessionRef = useRef<{
    libraryId: number;
    pointerId: number;
    startX: number;
    startY: number;
    active: boolean;
  } | null>(null);
  const dropTargetRef = useRef<number | null>(null);
  const suppressClickRef = useRef<number | null>(null);

  const reorderLibrary = (sourceId: number, targetId: number) => {
    if (sourceId === targetId) {
      return;
    }
    const next = [...libraries];
    const sourceIndex = next.findIndex((library) => library.id === sourceId);
    const targetIndex = next.findIndex((library) => library.id === targetId);
    if (sourceIndex >= 0 && targetIndex >= 0) {
      const [moved] = next.splice(sourceIndex, 1);
      next.splice(targetIndex, 0, moved);
      onReorder(next.map((library) => library.id));
    }
  };

  const clearDragState = () => {
    dragSessionRef.current = null;
    dropTargetRef.current = null;
    setDraggedId(null);
    setDropTargetId(null);
  };

  const beginLibraryDrag = (
    event: ReactPointerEvent<HTMLButtonElement>,
    libraryId: number,
  ) => {
    if (event.button !== 0) {
      return;
    }
    suppressClickRef.current = null;
    dragSessionRef.current = {
      libraryId,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveLibraryDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== event.pointerId) {
      return;
    }
    if (!session.active) {
      const distance = Math.hypot(
        event.clientX - session.startX,
        event.clientY - session.startY,
      );
      if (distance < 5) {
        return;
      }
      session.active = true;
      setDraggedId(session.libraryId);
    }

    event.preventDefault();
    const element = document.elementFromPoint(event.clientX, event.clientY);
    const item = element?.closest("[data-library-id]") as HTMLElement | null;
    const targetId = item ? Number(item.dataset.libraryId) : null;
    const nextTarget =
      targetId !== null && targetId !== session.libraryId ? targetId : null;
    if (dropTargetRef.current !== nextTarget) {
      dropTargetRef.current = nextTarget;
      setDropTargetId(nextTarget);
    }
  };

  const endLibraryDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== event.pointerId) {
      return;
    }

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (session.active) {
      event.preventDefault();
      suppressClickRef.current = session.libraryId;
      const targetId = dropTargetRef.current;
      if (targetId !== null) {
        reorderLibrary(session.libraryId, targetId);
      }
      window.setTimeout(() => {
        if (suppressClickRef.current === session.libraryId) {
          suppressClickRef.current = null;
        }
      }, 0);
    }
    clearDragState();
  };

  const handleLibraryKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    libraryId: number,
  ) => {
    if (
      !event.altKey ||
      (event.key !== "ArrowUp" && event.key !== "ArrowDown")
    ) {
      return;
    }
    const index = libraries.findIndex((library) => library.id === libraryId);
    const targetIndex =
      event.key === "ArrowUp" ? index - 1 : index + 1;
    if (index < 0 || targetIndex < 0 || targetIndex >= libraries.length) {
      return;
    }
    event.preventDefault();
    const next = [...libraries];
    [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
    onReorder(next.map((library) => library.id));
  };

  return (
    <aside className="glass-navigation flex h-full w-[264px] shrink-0 flex-col border-y-0 border-l-0 border-r">
      <div className="px-3 pt-3">
        <Button
          className="w-full justify-start gap-2 border-primary/20 bg-primary/12 text-foreground hover:bg-primary/18"
          size="sm"
          variant="outline"
          onClick={onCreate}
        >
          <FolderPlus className="size-4" aria-hidden />
          新建影片库
        </Button>
      </div>

      <div className="flex items-baseline justify-between px-5 pt-4 pb-2">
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
          <ul className="flex flex-col gap-1 pb-3">
            {libraries.map((library) => {
              const active = library.id === selectedId;
              const dropTarget =
                dropTargetId === library.id && draggedId !== library.id;
              const button = (
                <button
                  type="button"
                  aria-current={active ? "true" : undefined}
                  aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                  data-library-id={library.id}
                  onClick={() => {
                    if (suppressClickRef.current === library.id) {
                      suppressClickRef.current = null;
                      return;
                    }
                    onSelect(library.id);
                  }}
                  onClickCapture={(event) => {
                    if (suppressClickRef.current === library.id) {
                      event.preventDefault();
                      event.stopPropagation();
                      suppressClickRef.current = null;
                    }
                  }}
                  onKeyDown={(event) =>
                    handleLibraryKeyDown(event, library.id)
                  }
                  onPointerCancel={clearDragState}
                  onPointerDown={(event) =>
                    beginLibraryDrag(event, library.id)
                  }
                  onPointerMove={moveLibraryDrag}
                  onPointerUp={endLibraryDrag}
                  className={cn(
                    "group/library interactive-lift w-full touch-none rounded-lg px-2.5 py-2.5 text-left focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:outline-none",
                    active
                      ? "bg-brand-soft ring-1 ring-primary/35 shadow-[inset_0_1px_0_rgb(255_255_255_/_4%),0_10px_28px_rgb(0_0_0_/_18%)]"
                      : "hover:bg-accent/65 hover:shadow-[0_8px_22px_rgb(0_0_0_/_14%)]",
                    draggedId === library.id &&
                      "cursor-grabbing select-none opacity-55",
                    dropTarget && "bg-primary/10 ring-1 ring-primary/45",
                  )}
                >
                  <span className="flex items-start gap-2.5">
                    <span
                      className={cn(
                        "grid size-8 shrink-0 place-items-center rounded-md border transition-colors duration-200",
                        active
                          ? "border-primary/35 bg-primary/14 text-primary"
                          : "border-border/70 bg-background/35 text-muted-foreground group-hover/library:text-foreground",
                      )}
                    >
                      <LibraryIcon className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className={cn(
                            "min-w-0 flex-1 truncate text-[13px]",
                            active ? "font-semibold text-foreground" : "font-medium",
                          )}
                        >
                          {library.name}
                        </span>
                        <Badge
                          className="h-5 min-w-6 justify-center border-border/70 bg-background/35 px-1.5 text-[10px] tabular-nums"
                          variant="outline"
                        >
                          {library.movie_count}
                        </Badge>
                      </span>
                      <span className="mt-1 block truncate text-[11px] text-muted-foreground/90">
                        {library.path}
                      </span>
                    </span>
                    <span
                      className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground/35 transition-[color,background-color,opacity,transform] duration-200 group-hover/library:bg-background/45 group-hover/library:text-muted-foreground group-hover/library:opacity-100"
                      title="拖拽排序；Alt + 上/下也可调整顺序"
                    >
                      <GripVertical
                        className="size-4 cursor-grab active:cursor-grabbing"
                        aria-hidden
                      />
                    </span>
                  </span>
                </button>
              );

              return (
                <li key={library.id}>
                  <ContextMenu>
                    <ContextMenuTrigger asChild>{button}</ContextMenuTrigger>
                    <ContextMenuContent className="w-44">
                      <ContextMenuItem onSelect={() => onRename(library)}>
                        <PencilLine className="size-4" aria-hidden />
                        重命名
                      </ContextMenuItem>
                      <ContextMenuSeparator />
                      <ContextMenuItem
                        variant="destructive"
                        onSelect={() => onDelete(library)}
                      >
                        <Trash2 className="size-4" aria-hidden />
                        删除
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>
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
