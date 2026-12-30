import { memo } from "react";
import { Check, Play } from "lucide-react";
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

export const CoverCard = memo(function CoverCard(props: MovieItemProps) {
  const { movie, mode, index, checked, selected, selectionMode, actions } = props;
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
    >
      <div className="cover-frame" data-transition-cover>
        <CoverImage path={coverPathFor(movie, mode)} code={movie.code} />
        <button className="open-cover" type="button" {...movieButton(props)} />
        {selectionMode ? (
          <SelectionCheck checked={checked} />
        ) : (
          <div className="cover-actions">
            <span>{movie.duration ? formatClock(movie.duration) : ""}</span>
            <button
              type="button"
              className="cover-play"
              aria-label={"播放 " + movie.code}
              onClick={() => actions.play(movie)}
            >
              <Play size={17} fill="currentColor" aria-hidden />
            </button>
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
