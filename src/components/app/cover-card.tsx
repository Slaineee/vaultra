import { memo, useState, type ComponentProps, type SyntheticEvent } from "react";
import { Check, Play } from "lucide-react";
import { GlassButton } from "@/components/liquid-glass";
import { useAppearance } from "@/hooks/use-motion-mode";
import { CoverImage } from "./cover-image";
import { coverPathFor } from "@/lib/covers";
import { formatClock } from "@/lib/format";
import type { CoverMode, MovieActions, MovieSummary } from "@/lib/types";

export type MovieItemProps = {
  index: number;
  movie: MovieSummary;
  mode: CoverMode;
  selected: boolean;
  selectionMode: boolean;
  checked: boolean;
  actions: MovieActions;

  onToggleSelect: (movie: MovieSummary) => void;
};

export function movieButton({
  movie,
  checked,
  selectionMode,
  actions,
  onToggleSelect,
}: MovieItemProps) {
  return {
    "aria-label": selectionMode
      ? (checked ? "取消选择 " : "选择 ") + movie.code
      : "打开 " + movie.code + " 详情",
    "aria-pressed": selectionMode ? checked : undefined,
    id: "open-movie-" + movie.id,
    "data-open": movie.id,
    onClick: () => (selectionMode ? onToggleSelect(movie) : actions.open(movie)),
  };
}

export function SelectionCheck({ checked }: { checked: boolean }) {
  return (
    <span aria-hidden className="selection-check" data-checked={checked}>
      <Check size={14} strokeWidth={2.5} />
    </span>
  );
}

// Keep a real tab stop in every card. Mount the kit's contents only while
// that card's actions are visible, including the fade back out.
function PlayTarget({
  active,
  children,
  ...props
}: ComponentProps<"button"> & { active: boolean }) {
  return <button {...props}>{active && children}</button>;
}

export const CoverCard = memo(function CoverCard(props: MovieItemProps) {
  const { movie, mode, index, checked, selected, selectionMode, actions } = props;
  const { material } = useAppearance();
  const [active, setActive] = useState(false);
  const enter = () => setActive(true);
  const leave = async ({ currentTarget }: SyntheticEvent<HTMLElement>) => {
    const fades = currentTarget.querySelector(".cover-actions")?.getAnimations() ?? [];
    await Promise.allSettled(fades.map((fade) => fade.finished));
    if (currentTarget.isConnected && !currentTarget.matches(":hover, :focus-within")) {
      setActive(false);
    }
  };
  const play = {
    "aria-label": "播放 " + movie.code,
    onClick: () => actions.play(movie),
  };
  const title = movie.title?.trim() || movie.code;
  const meta = [
    movie.title?.trim() && movie.code,
    movie.maker || movie.series || movie.studio || movie.file_count + " 个文件",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <article
      className="cover-card"
      data-movie-id={movie.id}
      data-movie-index={index}
      data-selected={checked}
      data-detail={selected}
      data-selecting={selectionMode}
      onPointerEnter={enter}
      onPointerLeave={leave}
      onFocus={enter}
      onBlur={leave}
    >
      <div className="cover-frame" data-transition-cover>
        <CoverImage path={coverPathFor(movie, mode)} code={movie.code} />
        <button className="open-cover" type="button" {...movieButton(props)} />
        {selectionMode ? (
          <SelectionCheck checked={checked} />
        ) : (
          <div className="cover-actions">
            <span>{movie.duration ? formatClock(movie.duration) : ""}</span>
            {material === "liquid" ? (
              <GlassButton asChild className="cover-play w-10 !px-0" pull={false}>
                <PlayTarget active={active} type="button" {...play}>
                  <Play fill="currentColor" aria-hidden />
                </PlayTarget>
              </GlassButton>
            ) : (
              <button type="button" className="cover-play cover-play-solid" {...play}>
                <Play size={16} fill="currentColor" aria-hidden />
              </button>
            )}
          </div>
        )}
      </div>
      <div className="cover-caption">
        <p title={title}>{title}</p>
        <p title={meta}>{meta}</p>
      </div>
    </article>
  );
});
