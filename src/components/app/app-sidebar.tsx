import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { flushSync } from "react-dom";
import { LayoutGroup, motion } from "motion/react";
import {
  Bookmark,
  Building2,
  Clapperboard,
  ClipboardList,
  DatabaseZap,
  Film,
  FolderClosed,
  FolderOpen,
  GripVertical,
  HeartPulse,
  Inbox,
  ListVideo,
  LoaderCircle,
  PanelLeftClose,
  PanelLeftOpen,
  PencilLine,
  Plus,
  Settings,
  Tags,
  Trash2,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { useAppearance } from "@/hooks/use-motion-mode";
import { FACETS, GROUP_LABELS, type GroupKey, type Preset } from "@/lib/filters";
import { duration, ease } from "@/lib/motion";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { Library, ManagementTab } from "@/lib/types";
import { cn } from "@/lib/utils";
import { WindowBrand } from "./app-title-bar";

const icons: Record<GroupKey, LucideIcon> = {
  actor: UsersRound,
  series: ListVideo,
  maker: Clapperboard,
  studio: Building2,
  category: Tags,
};
const tools = [
  ["pending", "待处理", Inbox],
  ["jobs", "刮削任务", ClipboardList],
  ["health", "健康检查", HeartPulse],
] as const;

type AppSidebarProps = {
  onToggle: () => void;
  collapsed: boolean;
  section: GroupKey | "all";
  presets: Preset[];
  activePreset?: string;
  onBrowse: (key: GroupKey | "all") => void;
  onPreset: (preset: Preset) => void;
  onManage: (tab: ManagementTab) => void;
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

function Highlight({ library = false, moving = true }: { library?: boolean; moving?: boolean }) {
  const { reduced } = useAppearance();
  const className = cn("nav-highlight", library && "library-highlight");
  if (reduced || !moving) return <div aria-hidden className={className} />;
  return (
    <motion.div
      aria-hidden
      className={className}
      layoutId={library ? "library" : "section"}
      transition={{ duration: duration.navigation, ease }}
    >
      <motion.span
        className="nav-glint"
        initial={{ scaleX: 0.94, scaleY: 1.08 }}
        animate={{ scaleX: 1, scaleY: 1 }}
        transition={{ duration: duration.navigation, ease }}
      />
    </motion.div>
  );
}

function SidebarTooltip({
  collapsed,
  content,
  side = "right",
  children,
}: {
  collapsed: boolean;
  content: ReactNode;
  side?: "right" | "top";
  children: ReactNode;
}) {
  // Ctrl+B can move a trigger under a stationary pointer. Reset only the
  // popup so it can't finish its exit at the new position or steal focus.
  const layout = collapsed ? "icons" : "labels";
  const enabled = !!content;
  const [openIn, setOpenIn] = useState<typeof layout | null>(null);
  useLayoutEffect(() => setOpenIn(null), [layout, enabled]);

  return (
    <Tooltip
      open={enabled && openIn === layout}
      onOpenChange={(open) => setOpenIn(enabled && open ? layout : null)}
    >
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      {enabled && (
        <TooltipContent key={layout} side={side}>
          {content}
        </TooltipContent>
      )}
    </Tooltip>
  );
}

function NavButton({
  icon: Icon,
  label,
  active,
  collapsed,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  collapsed: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <SidebarTooltip collapsed={collapsed} content={collapsed && label}>
      <button
        type="button"
        className="nav-row"
        aria-label={label}
        aria-current={active ? "page" : undefined}
        disabled={disabled}
        onClick={onClick}
      >
        {active && <Highlight />}
        <Icon aria-hidden />
        <span className="nav-label">{label}</span>
      </button>
    </SidebarTooltip>
  );
}

function NavGroup({
  name,
  action,
  children,
}: {
  name: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="nav-group" aria-label={name}>
      <div className="nav-heading">
        <h2>{name}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function AppSidebar({
  onToggle,
  collapsed,
  section,
  presets,
  activePreset,
  onBrowse,
  onPreset,
  onManage,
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
  const { reduced } = useAppearance();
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

  const beginLibraryDrag = (event: ReactPointerEvent<HTMLButtonElement>, libraryId: number) => {
    if (event.button !== 0 || settlingId !== null || pendingId === libraryId) {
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
        actualIndex >= 0 && finalIndex >= 0 ? (finalIndex - actualIndex) * session.pitch : 0;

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

      if (reduced || typeof element.animate !== "function") {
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
          duration: duration.navigation * 1000,
          easing: "cubic-bezier(" + ease.join(",") + ")",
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
    if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) {
      return;
    }
    const index = libraries.findIndex((library) => library.id === libraryId);
    const targetIndex = event.key === "ArrowUp" ? index - 1 : index + 1;
    if (index < 0 || targetIndex < 0 || targetIndex >= libraries.length) {
      return;
    }
    event.preventDefault();
    const next = [...libraries];
    [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
    onReorder(next.map((library) => library.id));
  };

  const toggleLabel = collapsed ? "展开侧栏" : "收起侧栏";
  const CollapseIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const libraryIds = libraries.map((library) => library.id);
  const visualOrder = previewOrder ?? libraryIds;
  const dragPitch = dragSessionRef.current?.pitch ?? 0;

  const browse = (key: GroupKey | "all") => (
    <NavButton
      key={key}
      icon={key === "all" ? Film : icons[key]}
      label={key === "all" ? "全部影片" : GROUP_LABELS[key]}
      disabled={selectedId === null}
      active={selectedId !== null && activePreset === undefined && section === key}
      collapsed={collapsed}
      onClick={() => onBrowse(key)}
    />
  );

  const rail = (
    <aside className="shell-nav" id="navigation" data-collapsed={collapsed} aria-label="侧栏">
      <WindowBrand />
      <LayoutGroup id="navigation">
        <nav className="nav-scroll" aria-label="资料库导航">
          <NavGroup
            name="影片库"
            action={
              <SidebarTooltip collapsed={collapsed} content="新建影片库">
                <button
                  className="create-library"
                  type="button"
                  aria-label="新建影片库"
                  onClick={onCreate}
                >
                  <Plus size={17} aria-hidden />
                </button>
              </SidebarTooltip>
            }
          >
            <ul ref={listRef} className="nav-libraries">
              {libraries.map((library, index) => {
                const active = library.id === selectedId;
                const offset = (visualOrder.indexOf(library.id) - index) * dragPitch;
                const lifted = draggedId === library.id || settlingId === library.id;
                const pending = pendingId === library.id;
                const Icon = active ? FolderOpen : FolderClosed;
                const transform = lifted
                  ? "translate3d(0, var(--drag-y, 0px), 0)"
                  : offset
                    ? `translate3d(0, ${offset}px, 0)`
                    : undefined;
                const button = (
                  <button
                    type="button"
                    className={cn("nav-row library-row", lifted && "is-lifted")}
                    aria-busy={pending}
                    aria-label={library.name + " " + library.movie_count + " 部"}
                    aria-current={active ? "true" : undefined}
                    aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                    id={"library-" + library.id}
                    data-library-id={library.id}
                    onContextMenu={(event) => event.currentTarget.focus({ preventScroll: true })}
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
                    onKeyDown={(event) => handleLibraryKeyDown(event, library.id)}
                    onFocus={() => onPrefetch(library.id)}
                    onPointerCancel={resetDragState}
                    onPointerDown={(event) => beginLibraryDrag(event, library.id)}
                    onPointerEnter={() => onPrefetch(library.id)}
                    onPointerMove={moveLibraryDrag}
                    onPointerUp={endLibraryDrag}
                    style={transform ? { transform } : undefined}
                  >
                    {active && <Highlight library moving={!previewOrder} />}
                    <span className="library-symbol" aria-hidden>
                      {pending ? (
                        <LoaderCircle className="animate-spin" />
                      ) : (
                        <>
                          {collapsed ? (
                            <span className="library-monogram">
                              {Array.from(library.name)[0]}
                              <sup>{index + 1}</sup>
                            </span>
                          ) : (
                            <Icon />
                          )}
                          {libraries.length > 1 && <GripVertical className="drag-handle" />}
                        </>
                      )}
                    </span>
                    <span className="nav-label">{library.name}</span>
                    <span className="nav-count">{library.movie_count.toLocaleString()}</span>
                  </button>
                );
                return (
                  <li key={library.id}>
                    <ContextMenu>
                      <SidebarTooltip
                        collapsed={collapsed}
                        content={
                          draggedId === null && (
                            <>
                              <span className="block">
                                {library.name} · {library.movie_count} 部
                              </span>
                              <span className="block text-primary">{library.path}</span>
                              {libraries.length > 1 && (
                                <span className="mt-1 block">拖动或按 Alt + ↑ / ↓ 排序</span>
                              )}
                            </>
                          )
                        }
                      >
                        <ContextMenuTrigger asChild>{button}</ContextMenuTrigger>
                      </SidebarTooltip>
                      <ContextMenuContent
                        aria-labelledby={"library-" + library.id}
                        className="w-44"
                      >
                        <ContextMenuGroup>
                          <ContextMenuItem onSelectAfterClose={() => onRename(library)}>
                            <PencilLine aria-hidden />
                            重命名
                          </ContextMenuItem>
                          <ContextMenuSeparator />
                          <ContextMenuItem
                            variant="destructive"
                            onSelectAfterClose={() => onDelete(library)}
                          >
                            <Trash2 aria-hidden />
                            删除
                          </ContextMenuItem>
                        </ContextMenuGroup>
                      </ContextMenuContent>
                    </ContextMenu>
                  </li>
                );
              })}
            </ul>
          </NavGroup>
          <NavGroup name="浏览">
            {browse("all")}
            {FACETS.map(browse)}
          </NavGroup>
          {!!presets.length && (
            <NavGroup name="已保存的筛选">
              {presets.map((preset) => (
                <NavButton
                  key={preset.name}
                  label={preset.name}
                  icon={Bookmark}
                  collapsed={collapsed}
                  active={activePreset === preset.name}
                  onClick={() => onPreset(preset)}
                />
              ))}
            </NavGroup>
          )}
          <NavGroup name="管理">
            {tools.map(([key, label, icon]) => (
              <NavButton
                key={key}
                label={label}
                icon={icon}
                collapsed={collapsed}
                disabled={selectedId === null}
                onClick={() => onManage(key)}
              />
            ))}
          </NavGroup>
        </nav>
      </LayoutGroup>
      <div className="nav-footer">
        {!dbReady && (
          <NavButton
            icon={DatabaseZap}
            label="数据库异常，查看设置"
            collapsed={collapsed}
            onClick={onOpenSettings}
          />
        )}
        <div className="nav-utilities">
          <NavButton icon={Settings} label="设置" collapsed={collapsed} onClick={onOpenSettings} />
          <SidebarTooltip collapsed={collapsed} content={toggleLabel + " · Ctrl+B"} side="top">
            <button
              className="rail-toggle"
              type="button"
              aria-label={toggleLabel}
              aria-expanded={!collapsed}
              aria-controls="navigation"
              aria-keyshortcuts="Control+b"
              onClick={onToggle}
            >
              <CollapseIcon size={17} aria-hidden />
            </button>
          </SidebarTooltip>
        </div>
      </div>
    </aside>
  );

  // Hovering a labelled row must not prime the next icon for an instant hint.
  return <TooltipProvider skipDelayDuration={0}>{rail}</TooltipProvider>;
}
