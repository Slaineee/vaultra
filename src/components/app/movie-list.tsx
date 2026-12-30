import { memo } from "react";
import { PencilLine, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CoverImage } from "./cover-image";
import { SelectionCheck, movieButton, type MovieItemProps } from "./cover-card";
import { coverPathFor } from "@/lib/covers";
import { formatDuration } from "@/lib/format";

export const MovieListRow = memo(function MovieListRow(props: MovieItemProps) {
  const { movie, mode, index, checked, selected, selectionMode, actions } = props;
  const title = movie.title?.trim() || movie.code;
  const extra = [movie.code, movie.series, movie.file_count + " 个文件"]
    .filter(Boolean)
    .join(" · ");
  const studio = movie.maker || movie.studio;
  return (
    <article
      className="movie-row"
      data-movie-id={movie.id}
      data-movie-index={index}
      data-selected={checked}
      data-detail={selected}
    >
      <button type="button" className="movie-title-cell" {...movieButton(props)}>
        {selectionMode && <SelectionCheck checked={checked} />}
        <span className="movie-thumb" data-mode={mode} data-transition-cover>
          <CoverImage path={coverPathFor(movie, mode)} code={movie.code} />
        </span>
        <span className="row-copy">
          <span className="row-title" title={title}>
            {title}
          </span>
          <span title={extra}>{extra}</span>
          {movie.primary_path && (
            <span title={movie.primary_path} className="row-path" dir="auto">
              {movie.primary_path}
            </span>
          )}
        </span>
        <span className="row-studio">
          {studio && <span title={studio}>{studio}</span>}
          {movie.actors && <span title={movie.actors}>{movie.actors}</span>}
        </span>
        <span className="row-time">
          <span>{formatDuration(movie.duration)}</span>
          {movie.release_date && <span>{movie.release_date}</span>}
        </span>
      </button>
      {!selectionMode && (
        <div className="row-actions">
          <Button
            aria-label={"修改 " + movie.code + " 信息"}
            size="icon-sm"
            variant="ghost"
            title="修改信息"
            onClick={() => actions.edit(movie)}
          >
            <PencilLine aria-hidden />
          </Button>
          <Button
            aria-label={"播放 " + movie.code}
            size="icon-sm"
            variant="ghost"
            title="播放"
            onClick={() => actions.play(movie)}
          >
            <Play aria-hidden />
          </Button>
        </div>
      )}
    </article>
  );
});
