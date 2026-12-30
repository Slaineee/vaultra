import { memo, useEffect, useRef, useState } from "react";
import { Button as GlassButton } from "glisse";
import { Check, Play } from "lucide-react";
import { useAppearance } from "@/hooks/use-motion-mode";
import { CoverImage } from "./cover-image";
import { coverPathFor } from "@/lib/covers";
import { formatClock } from "@/lib/format";
import { duration } from "@/lib/motion";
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

function PlayControl({ code, play }: { code: string; play: () => void }) {
  const { material, reduced } = useAppearance();
  const props = { "aria-label": "播放 " + code, onClick: play };
  return material === "liquid" && !reduced ? (
    <GlassButton
      type="button"
      size="lg"
      icon={<Play fill="currentColor" aria-hidden />}
      {...props}
    />
  ) : (
    <button type="button" className="flat-play" {...props}>
      <Play size={17} fill="currentColor" aria-hidden />
    </button>
  );
}

export const CoverCard = memo(function CoverCard(props: MovieItemProps) {
  const { movie, mode, index, checked, selected, selectionMode, actions } = props;
  const [showPlay, setShowPlay] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const reveal = (show: boolean, delay: number) => {
    window.clearTimeout(timer.current);
    if (delay) timer.current = window.setTimeout(() => setShowPlay(show), delay);
    else setShowPlay(show);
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
      onPointerEnter={() => {
        if (!selectionMode) reveal(true, 45);
      }}
      onPointerLeave={(event) => {
        if (!event.currentTarget.matches(":focus-within")) reveal(false, duration.hover * 1000);
      }}
      onFocus={() => {
        if (!selectionMode) reveal(true, 0);
      }}
      onBlur={(event) => {
        if (
          !event.currentTarget.contains(event.relatedTarget) &&
          !event.currentTarget.matches(":hover")
        )
          reveal(false, 0);
      }}
    >
      <div className="cover-frame" data-transition-cover>
        <CoverImage path={coverPathFor(movie, mode)} code={movie.code} />
        <button className="open-cover" type="button" {...movieButton(props)} />
        {selectionMode ? (
          <SelectionCheck checked={checked} />
        ) : (
          <div className="cover-actions">
            <span>{movie.duration ? formatClock(movie.duration) : ""}</span>
            {showPlay && <PlayControl code={movie.code} play={() => actions.play(movie)} />}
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
