import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { flushSync } from "react-dom";
import {
  FolderPlus,
  GripVertical,
  Library as LibraryIcon,
  LoaderCircle,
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
  pendingId: number | null;
  dbReady: boolean;
  onSelect: (id: number) => void;
  onPrefetch: (id: number) => void;
  onCreate: () => void;
  onOpenSettings: () => void;
  onRename: (library: Library) => void;
  onDelete: (library: Library) => void;
  onReorder: (libraryIds: number[]) => void;
};

type LibraryDragSession = {
  libraryId: number;
  pointerId: number;
  startY: number;
  dragY: number;
  moving: boolean;
  pitch: number;
  centers: Map<number, number>;
};

/** The sidebar only creates, orders and switches libraries. */
export function AppSidebar({
  libraries,
  selectedId,
  pendingId,
  dbReady,
  onSelect,
  onPrefetch,
  onCreate,
  onOpenSettings,
  onRename,
  onDelete,
  onReorder,
}: AppSidebarProps) {
  const [draggedId, setDraggedId] = useState<number | null>(null);
  const [settlingId, setSettlingId] = useState<number | null>(null);
  const [previewOrder, setPreviewOrder] = useState<number[] | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const draggedElementRef = useRef<HTMLElement | null>(null);
  const previewOrderRef = useRef<number[] | null>(null);
  const settleAnimationRef = useRef<Animation | null>(null);
  const dragSessionRef = useRef<LibraryDragSession | null>(null);
  const suppressClickRef = useRef<number | null>(null);

  const clearSettleAnimation = () => {
    const animation = settleAnimationRef.current;
    settleAnimationRef.current = null;
    animation?.cancel();
  };

  const resetDragState = () => {
    clearSettleAnimation();
    draggedElementRef.current?.style.removeProperty("--drag-y");
    draggedElementRef.current = null;
    dragSessionRef.current = null;
    previewOrderRef.current = null;
    setDraggedId(null);
    setSettlingId(null);
    setPreviewOrder(null);
  };

  useEffect(
    () => () => {
      clearSettleAnimation();
      draggedElementRef.current?.style.removeProperty("--drag-y");
    },
    [],
  );

  const updatePreviewOrder = (nextOrder: number[]) => {
    if (previewOrderRef.current?.join(",") === nextOrder.join(",")) {
      return;
    }
    previewOrderRef.current = nextOrder;
    setPreviewOrder(nextOrder);
  };

  const beginLibraryDrag = (
    event: ReactPointerEvent<HTMLButtonElement>,
    libraryId: number,
  ) => {
    if (
      event.button !== 0 ||
      settlingId !== null ||
      pendingId === libraryId
    ) {
      return;
    }
    resetDragState();
    suppressClickRef.current = null;
    const rows = Array.from(
      listRef.current?.querySelectorAll<HTMLElement>("[data-library-id]") ?? [],
    );
    const centers = new Map<number, number>();
    rows.forEach((row) => {
      const id = Number(row.dataset.libraryId);
      const rect = row.getBoundingClientRect();
      centers.set(id, rect.top + rect.height / 2);
    });
    const firstCenter = centers.get(libraries[0]?.id ?? -1);
    const secondCenter = centers.get(libraries[1]?.id ?? -1);
    const pitch =
      firstCenter !== undefined && secondCenter !== undefined
        ? secondCenter - firstCenter
        : (rows[0]?.offsetHeight ?? 0) + 4;
    dragSessionRef.current = {
      libraryId,
      pointerId: event.pointerId,
      startY: event.clientY,
      dragY: 0,
      moving: false,
      pitch,
      centers,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveLibraryDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== event.pointerId) {
      return;
    }
    if (!session.moving) {
      if (Math.abs(event.clientY - session.startY) < 5) {
        return;
      }
      session.moving = true;
      clearSettleAnimation();
      draggedElementRef.current = event.currentTarget;
      draggedElementRef.current.style.setProperty("--drag-y", "0px");
      setDraggedId(session.libraryId);
      setSettlingId(null);
      setPreviewOrder(libraries.map((library) => library.id));
      previewOrderRef.current = libraries.map((library) => library.id);
    }

    event.preventDefault();
    const dragY = event.clientY - session.startY;
    session.dragY = dragY;
    event.currentTarget.style.setProperty("--drag-y", `${dragY}px`);

    const nextOrder = libraries
      .map((library) => library.id)
      .filter((id) => id !== session.libraryId);
    const targetIndex = nextOrder.reduce((count, id) => {
      const center = session.centers.get(id);
      return center !== undefined && event.clientY > center ? count + 1 : count;
    }, 0);
    nextOrder.splice(targetIndex, 0, session.libraryId);
    updatePreviewOrder(nextOrder);
  };

  const endLibraryDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== event.pointerId) {
      return;
    }

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (session.moving) {
      event.preventDefault();
      suppressClickRef.current = session.libraryId;
      const finalOrder = previewOrderRef.current ?? libraries.map((item) => item.id);
      const orderChanged = finalOrder.some(
        (libraryId, index) => libraryId !== libraries[index]?.id,
      );
      const element = event.currentTarget;
      const libraryIds = libraries.map((library) => library.id);
      const actualIndex = libraryIds.indexOf(session.libraryId);
      const finalIndex = finalOrder.indexOf(session.libraryId);
      const finalOffset =
        actualIndex >= 0 && finalIndex >= 0
          ? (finalIndex - actualIndex) * session.pitch
          : 0;

      flushSync(() => {
        setDraggedId(null);
        setSettlingId(session.libraryId);
      });

      const commitDrop = () => {
        element.style.setProperty("--drag-y", `${finalOffset}px`);
        const rows = Array.from(
          listRef.current?.querySelectorAll<HTMLElement>("[data-library-id]") ?? [],
        );
        // Layout reorder and transform cleanup must land in the same frame.
        // Letting transform transitions run here moves every row twice.
        rows.forEach((row) => row.style.setProperty("transition", "none"));
        flushSync(() => {
          dragSessionRef.current = null;
          previewOrderRef.current = null;
          draggedElementRef.current = null;
          setDraggedId(null);
          setSettlingId(null);
          setPreviewOrder(null);
          if (orderChanged) {
            onReorder(finalOrder);
          }
        });
        element.style.removeProperty("--drag-y");
        window.requestAnimationFrame(() => {
          rows.forEach((row) => row.style.removeProperty("transition"));
        });
        window.setTimeout(() => {
          if (suppressClickRef.current === session.libraryId) {
            suppressClickRef.current = null;
          }
        }, 0);
      };

      const motionMode = document.documentElement.dataset.motion;
      const reducedMotion =
        motionMode === "reduced" ||
        (motionMode !== "full" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches);

      if (reducedMotion || typeof element.animate !== "function") {
        commitDrop();
        return;
      }

      // Let every row finish its preview transition before the real order is
      // committed. This avoids a second layout shift in the release frame.
      const animation = element.animate(
        [
          { transform: `translate3d(0, ${session.dragY}px, 0)` },
          { transform: `translate3d(0, ${finalOffset}px, 0)` },
        ],
        {
          duration: 220,
          easing: "cubic-bezier(0.16, 1, 0.3, 1)",
          fill: "both",
        },
      );
      settleAnimationRef.current = animation;
      animation.finished
        .then(() => {
          if (settleAnimationRef.current === animation) {
            settleAnimationRef.current = null;
          }
          element.style.setProperty("--drag-y", `${finalOffset}px`);
          animation.cancel();
          commitDrop();
        })
        .catch(() => {
          if (settleAnimationRef.current === animation) {
            settleAnimationRef.current = null;
          }
        });
      return;
    }
    resetDragState();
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

  const libraryIds = libraries.map((library) => library.id);
  const visualOrder = previewOrder ?? libraryIds;
  const dragPitch = dragSessionRef.current?.pitch ?? 0;

  return (
    <aside className="shell-nav flex h-full w-[264px] shrink-0 flex-col border-y-0 border-l-0 border-r">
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
          <ul ref={listRef} className="flex flex-col gap-1 pb-3">
            {libraries.map((library) => {
              const active = library.id === selectedId;
              const actualIndex = libraries.findIndex(
                (item) => item.id === library.id,
              );
              const visualIndex = visualOrder.indexOf(library.id);
              const offset =
                actualIndex >= 0 && visualIndex >= 0
                  ? (visualIndex - actualIndex) * dragPitch
                  : 0;
              const dragging = draggedId === library.id;
              const settling = settlingId === library.id;
              const pending = pendingId === library.id;
              const lifted = dragging || settling;
              const transform = dragging
                ? "translate3d(0, var(--drag-y, 0px), 0)"
                : settling
                  ? "translate3d(0, var(--drag-y, 0px), 0)"
                  : offset !== 0
                    ? `translate3d(0, ${offset}px, 0)`
                    : undefined;
              const button = (
                <button
                  type="button"
                  aria-busy={pending}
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
                  onFocus={() => onPrefetch(library.id)}
                  onPointerCancel={resetDragState}
                  onPointerDown={(event) =>
                    beginLibraryDrag(event, library.id)
                  }
                  onPointerEnter={() => onPrefetch(library.id)}
                  onPointerMove={moveLibraryDrag}
                  onPointerUp={endLibraryDrag}
                  style={transform ? { transform } : undefined}
                  className={cn(
                    "group/library w-full touch-none rounded-lg px-2.5 py-2.5 text-left transition-[transform,background-color,border-color,box-shadow,opacity] duration-200 ease-out focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:outline-none",
                    !lifted &&
                      (active
                        ? "bg-primary/12 shadow-[inset_0_1px_0_rgb(255_255_255_/_5%)] hover:bg-primary/16"
                        : "hover:bg-accent/55"),
                    dragging &&
                      "relative z-10 cursor-grabbing select-none bg-popover text-foreground shadow-[inset_0_1px_0_rgb(255_255_255_/_7%),inset_0_0_0_1px_rgb(95_192_221_/_22%)] transition-none",
                    settling &&
                      "relative z-10 bg-popover text-foreground shadow-[inset_0_1px_0_rgb(255_255_255_/_5%),inset_0_0_0_1px_rgb(95_192_221_/_14%)] transition-none",
                    lifted && "opacity-100",
                  )}
                >
                  <span className="flex items-start gap-2.5">
                    <span
                      className={cn(
                        "grid size-8 shrink-0 place-items-center rounded-md border transition-[color,background-color,border-color,box-shadow] duration-200",
                        active
                          ? "border-transparent bg-primary text-primary-foreground shadow-[0_7px_18px_rgb(95_192_221_/_18%)]"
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
                          className={cn(
                            "h-5 min-w-6 justify-center px-1.5 text-[10px] tabular-nums",
                            active
                              ? "border-primary/20 bg-primary/14 text-primary"
                              : "border-border/70 bg-background/35",
                          )}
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
                      className={cn(
                        "grid size-7 shrink-0 place-items-center rounded-md transition-[color,background-color,opacity,transform] duration-200 group-hover/library:bg-background/45 group-hover/library:opacity-100",
                        pending
                          ? "text-primary"
                          : active
                          ? "text-primary/70 group-hover/library:text-primary"
                          : "text-muted-foreground/35 group-hover/library:text-muted-foreground",
                      )}
                      title={
                        pending
                          ? "正在读取影片库"
                          : "拖拽排序；Alt + 上/下也可调整顺序"
                      }
                    >
                      {pending ? (
                        <LoaderCircle
                          className="size-4 animate-spin"
                          strokeWidth={1.5}
                          aria-hidden
                        />
                      ) : (
                        <GripVertical
                          className="size-4 cursor-grab active:cursor-grabbing"
                          aria-hidden
                        />
                      )}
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
