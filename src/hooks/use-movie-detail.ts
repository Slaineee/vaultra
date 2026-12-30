import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api, isDemoMode } from "@/lib/api";
import { pickCoverImage } from "@/lib/pickers";
import type { CoverKind, MovieDetail, MovieFile, MovieMetaInput, MovieSummary } from "@/lib/types";

export function useMovieDetail(
  selectedId: number | null,
  setBusyAction: (action: string | null) => void,
  refreshMovies: () => Promise<void>,
) {
  const detailRequestRef = useRef(0);
  const current = useRef<{ library: number | null; movie: number | null }>({
    library: null,
    movie: null,
  });
  const [selectedMovieId, setSelectedMovieId] = useState<number | null>(null);
  const [detail, setDetail] = useState<MovieDetail | null>(null);
  const [detailLibraryId, setDetailLibraryId] = useState<number | null>(null);
  const [files, setFiles] = useState<MovieFile[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  const [editIntent, setEditIntent] = useState(false);
  const consumeEditIntent = useCallback(() => {
    setEditIntent(false);
  }, []);

  const closeDetail = useCallback(() => {
    detailRequestRef.current++;
    setSelectedMovieId(null);
    setDetail(null);
    setFiles([]);
    setDetailLibraryId(null);
    setEditIntent(false);
    setDetailLoading(false);
  }, []);
  useEffect(closeDetail, [selectedId, closeDetail]);
  current.current = { library: selectedId, movie: selectedMovieId };
  const loadDetail = useCallback(
    async (movieId: number) => {
      const libraryId = selectedId;
      if (libraryId === null) {
        toast.error("请先选择影片库。");
        return;
      }
      // Only the newest request may write state: opening movie B right after A
      // used to let A's slower answer overwrite B and show the wrong movie.
      const request = detailRequestRef.current + 1;
      detailRequestRef.current = request;
      setDetailLoading(true);
      try {
        const [movie, movieFiles] = await Promise.all([
          api.getMovie(movieId),
          api.getMovieFiles(movieId, libraryId),
        ]);
        if (detailRequestRef.current !== request) {
          return;
        }
        setDetail(movie);
        setDetailLibraryId(libraryId);
        setFiles(movieFiles);
      } catch (error) {
        if (detailRequestRef.current !== request) {
          return;
        }
        toast.error(`读取影片详情失败：${error}`);
        setDetail(null);
        setDetailLibraryId(null);
        setFiles([]);
      } finally {
        if (detailRequestRef.current === request) {
          setDetailLoading(false);
        }
      }
    },
    [selectedId],
  );

  const openMovie = useCallback(
    (movie: MovieSummary) => {
      setEditIntent(false);
      setSelectedMovieId(movie.id);
      void loadDetail(movie.id);
    },
    [loadDetail],
  );

  const playMovie = useCallback(
    async (movieId: number) => {
      const libraryId = selectedId;
      if (libraryId === null) {
        toast.error("请先选择影片库。");
        return;
      }
      try {
        const message = await api.openMovie(movieId, libraryId);
        toast.success(message);
      } catch (error) {
        toast.error(`打开影片失败：${error}`);
      }
    },
    [selectedId],
  );

  const playMovieFile = useCallback(
    async (fileId: number) => {
      const libraryId = selectedId;
      if (libraryId === null) {
        toast.error("请先选择影片库。");
        return;
      }
      try {
        const path = await api.openMovieFile(fileId, libraryId);
        toast.success(`已播放：${path}`);
      } catch (error) {
        toast.error(`打开文件失败：${error}`);
      }
    },
    [selectedId],
  );

  const saveMeta = useCallback(
    async (input: Omit<MovieMetaInput, "movie_id">) => {
      if (!detail) {
        return false;
      }
      setBusyAction("meta");
      try {
        await api.updateMovieMeta({ ...input, movie_id: detail.id });
        toast.success("影片信息已保存。");
        await Promise.all([
          refreshMovies(),
          current.current.library === selectedId && current.current.movie === detail.id
            ? loadDetail(detail.id)
            : null,
        ]);
        return true;
      } catch (error) {
        toast.error(`保存失败：${error}`);
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    [detail, loadDetail, refreshMovies, selectedId],
  );

  const uploadCover = useCallback(
    async (kind: CoverKind) => {
      if (!detail) {
        return;
      }
      try {
        const source = await pickCoverImage(kind);
        if (!source) {
          if (isDemoMode) {
            toast.info("演示模式不会读取本地图片。");
          }
          return;
        }
        setBusyAction(`cover-${kind}`);
        await api.setMovieCover(detail.id, kind, source);

        toast.success(kind === "portrait" ? "竖版封面已更新。" : "横版封面已更新。");
        await Promise.all([
          refreshMovies(),
          current.current.library === selectedId && current.current.movie === detail.id
            ? loadDetail(detail.id)
            : null,
        ]);
      } catch (error) {
        toast.error(`封面更新失败：${error}`);
      } finally {
        setBusyAction(null);
      }
    },
    [detail, loadDetail, selectedId, refreshMovies],
  );

  const clearCover = useCallback(
    async (kind: CoverKind) => {
      if (!detail) {
        return;
      }
      setBusyAction(`cover-${kind}`);
      try {
        await api.setMovieCover(detail.id, kind, null);

        toast.success("封面已移除。");
        await Promise.all([
          refreshMovies(),
          current.current.library === selectedId && current.current.movie === detail.id
            ? loadDetail(detail.id)
            : null,
        ]);
      } catch (error) {
        toast.error(`移除封面失败：${error}`);
      } finally {
        setBusyAction(null);
      }
    },
    [detail, loadDetail, selectedId, refreshMovies],
  );

  const revealLocation = useCallback(
    async (movie: MovieSummary) => {
      const libraryId = selectedId;
      if (libraryId === null) {
        toast.error("请先选择影片库。");
        return;
      }
      try {
        const path = await api.openMovieLocation(movie.id, libraryId);
        toast.success(`已在文件管理器中定位：${path}`);
      } catch (error) {
        toast.error(`打开位置失败：${error}`);
      }
    },
    [selectedId],
  );

  const openCover = useCallback(async (movie: MovieSummary, kind: CoverKind) => {
    try {
      await api.openCoverFile(movie.id, kind);
    } catch (error) {
      toast.error(`查看封面失败：${error}`);
    }
  }, []);

  const editMovie = useCallback(
    (movie: MovieSummary) => {
      setEditIntent(true);
      setSelectedMovieId(movie.id);
      void loadDetail(movie.id);
    },
    [loadDetail],
  );

  // The previous movie's detail lingers in state while the next one loads, so
  // only hand the sheet a detail that matches the current selection. Otherwise
  // the stale panel stays on screen and its buttons act on the wrong movie.
  const visibleDetail =
    selectedMovieId !== null && detail?.id === selectedMovieId && detailLibraryId === selectedId
      ? detail
      : null;

  const reloadDetail = useCallback(
    async (movieId?: number) => {
      const target = current.current;
      if (
        target.library === selectedId &&
        target.movie !== null &&
        (movieId === undefined || movieId === target.movie)
      ) {
        await loadDetail(target.movie);
      }
    },
    [loadDetail, selectedId],
  );
  const refreshDetail = useCallback(async () => {
    await Promise.all([refreshMovies(), reloadDetail()]);
  }, [refreshMovies, reloadDetail]);

  return {
    selectedMovieId,
    visibleDetail,
    files,
    detailLoading,
    closeDetail,
    refreshDetail,
    reloadDetail,
    openMovie,
    editMovie,
    revealLocation,
    openCover,
    playMovie,
    playMovieFile,
    saveMeta,
    editIntent,
    consumeEditIntent,
    uploadCover,
    clearCover,
  };
}
