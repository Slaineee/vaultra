import { useState, type ReactNode } from "react";
import { FolderOpen, Images, PencilLine, Play, Sparkles, Trash2 } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { COVER_MODES, COVER_MODE_ORDER } from "@/lib/covers";
import type { MovieActions, MovieSummary } from "@/lib/types";

/** One Radix menu for the entire virtual viewport. Keep it attached to the
 * specific row's snapshot, and discard it if that row leaves the result. */
export function MovieMenu({
  children,
  movies,
  actions,
  disabled,
}: {
  children: ReactNode;
  movies: MovieSummary[];
  actions: MovieActions;
  disabled: boolean;
}) {
  const [target, setTarget] = useState<MovieSummary | null>(null);
  const movie = !disabled && target && movies.includes(target) ? target : null;
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild disabled={disabled}>
        <div
          className="virtual-collection"
          onContextMenuCapture={(event) => {
            const row = (event.target as HTMLElement).closest<HTMLElement>("[data-movie-id]");
            const item = row && movies[Number(row.dataset.movieIndex)];
            if (disabled || !row || !item || item.id !== Number(row.dataset.movieId)) {
              event.preventDefault();
              event.stopPropagation();
              return;
            }
            row.querySelector<HTMLElement>("[data-open]")?.focus({ preventScroll: true });
            setTarget(item);
          }}
        >
          {children}
        </div>
      </ContextMenuTrigger>
      {movie && (
        <ContextMenuContent
          aria-labelledby={"open-movie-" + movie.id}
          className="w-48"
          collisionPadding={8}
        >
          <ContextMenuGroup>
            <ContextMenuItem onSelect={() => actions.play(movie)}>
              <Play aria-hidden />
              播放
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => actions.scrape(movie)}>
              <Sparkles aria-hidden />
              刮削信息
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => actions.edit(movie)}>
              <PencilLine aria-hidden />
              修改信息
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => actions.revealLocation(movie)}>
              <FolderOpen aria-hidden />
              打开位置
            </ContextMenuItem>
            <ContextMenuSub>
              <ContextMenuSubTrigger>
                <Images aria-hidden />
                查看封面
              </ContextMenuSubTrigger>
              <ContextMenuSubContent className="w-36">
                <ContextMenuGroup>
                  {COVER_MODE_ORDER.map((kind) => (
                    <ContextMenuItem
                      key={kind}
                      disabled={!movie[COVER_MODES[kind].field]}
                      onSelect={() => actions.openCover(movie, kind)}
                    >
                      {COVER_MODES[kind].label}
                    </ContextMenuItem>
                  ))}
                </ContextMenuGroup>
              </ContextMenuSubContent>
            </ContextMenuSub>
            <ContextMenuSeparator />
            <ContextMenuItem variant="destructive" onSelectAfterClose={() => actions.remove(movie)}>
              <Trash2 aria-hidden />
              删除
            </ContextMenuItem>
          </ContextMenuGroup>
        </ContextMenuContent>
      )}
    </ContextMenu>
  );
}
