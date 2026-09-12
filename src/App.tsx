import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SearchX } from "lucide-react";
import { toast } from "sonner";
import { AppSidebar } from "@/components/app/app-sidebar";
import { CoverWall } from "@/components/app/cover-wall";
import { DropOverlay } from "@/components/app/drop-overlay";
import { EmptyLibraryState, NoLibraryState } from "@/components/app/empty-states";
import { LibraryDialog } from "@/components/app/library-dialog";
import { LibraryHeader, type GroupFilter } from "@/components/app/library-header";
import { ManualPathDialog } from "@/components/app/manual-path-dialog";
import { MovieDetailSheet } from "@/components/app/movie-detail-sheet";
import { MovieList } from "@/components/app/movie-list";
import { ScrapeDialog } from "@/components/app/scrape-dialog";
import { StatsDialog } from "@/components/app/stats-dialog";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useDragDrop } from "@/hooks/use-drag-drop";
import { useElementHeight } from "@/hooks/use-element-height";
import { useLibraries } from "@/hooks/use-libraries";
import { useMovies } from "@/hooks/use-movies";
import { useScanProgress } from "@/hooks/use-scan-progress";
import { useScrapeProgress } from "@/hooks/use-scrape-progress";
import { useUiSettings } from "@/hooks/use-ui-settings";
import { api, isDemoMode } from "@/lib/api";
import { clampCoverSize } from "@/lib/covers";
import { pickCoverImage, pickVideoFiles } from "@/lib/pickers";
import type {
  CoverKind,
  LibraryStats,
  MovieDetail,
  MovieFile,
  MovieMetaInput,
  MovieSummary,
  UiSettings,
} from "@/lib/types";

function uniqueValues(values: Array<string | null>): string[] {
  const set = new Set<string>();
  values.forEach((value) => {
    const trimmed = value?.trim();
    if (trimmed) {
      set.add(trimmed);
    }
  });
  return [...set].sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
}

function useWindowBackdrop() {
  useEffect(() => {
    if (isDemoMode) {
      return;
    }

    let disposed = false;

    async function activate() {
      const userAgentData = (
        navigator as Navigator & {
          userAgentData?: {
            getHighEntropyValues?: (
              hints: string[],
            ) => Promise<{ platformVersion?: string }>;
          };
        }
      ).userAgentData;

      let windows11 = false;
      try {
        const values = await userAgentData?.getHighEntropyValues?.(["platformVersion"]);
        const major = Number((values?.platformVersion ?? "0").split(".")[0]);
        // Windows 11 reports platform version 13.0.0 and newer.
        windows11 = Number.isFinite(major) && major >= 13;
      } catch {
        windows11 = false;
      }

      if (!windows11) {
        return;
      }

      const applied = await api.enableWindowBackdrop().catch(() => false);
      if (!disposed && applied) {
        document.documentElement.dataset.systemBackdrop = "active";
      }
    }

    void activate();
    return () => {
      disposed = true;
    };
  }, []);
}

function App() {
  const {
    libraries,
    selected,
    selectedId,
    setSelectedId,
    refresh: refreshLibraries,
    create: createLibrary,
  } = useLibraries();
  const { movies, loading: moviesLoading, refresh: refreshMovies } = useMovies(selectedId);
  const { settings, update: updateSetting } = useUiSettings();
  const { progress, setProgress, clear: clearProgress } = useScanProgress();
  const {
    progress: scrapeProgress,
    clear: clearScrapeProgress,
  } = useScrapeProgress();

  const [dbReady, setDbReady] = useState(false);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<GroupFilter>({ kind: "all", value: null });
  const [selectedMovieId, setSelectedMovieId] = useState<number | null>(null);
  const [detail, setDetail] = useState<MovieDetail | null>(null);
  const [files, setFiles] = useState<MovieFile[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const [stats, setStats] = useState<LibraryStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [libraryDialogOpen, setLibraryDialogOpen] = useState(false);
  const [manualDialogOpen, setManualDialogOpen] = useState(false);
  const [scrapeDialogOpen, setScrapeDialogOpen] = useState(false);
  const [scrapeBusy, setScrapeBusy] = useState(false);
  const [logPath, setLogPath] = useState<string | null>(null);
  const [headerRef, headerHeight] = useElementHeight<HTMLElement>();
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useWindowBackdrop();

  useEffect(() => {
    api
      .dbSelfTest()
      .then(() => setDbReady(true))
      .catch(() => setDbReady(false));
  }, []);

  useEffect(() => {
    api
      .logFilePath()
      .then(setLogPath)
      .catch(() => setLogPath(null));
  }, []);

  useEffect(() => {
    setQuery("");
    setGroup({ kind: "all", value: null });
    setSelectedMovieId(null);
    setDetail(null);
    setFiles([]);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [selectedId]);

  const seriesOptions = useMemo(
    () => uniqueValues(movies.map((movie) => movie.series)),
    [movies],
  );
  const studioOptions = useMemo(
    () => uniqueValues(movies.map((movie) => movie.studio)),
    [movies],
  );

  const visibleMovies = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = movies.filter((movie) => {
      const matchesQuery =
        !needle ||
        movie.code.toLowerCase().includes(needle) ||
        (movie.title ?? "").toLowerCase().includes(needle);
      const matchesGroup =
        group.kind === "all" ||
        (group.kind === "series"
          ? movie.series === group.value
          : movie.studio === group.value);
      return matchesQuery && matchesGroup;
    });

    const sorted = [...filtered];
    if (settings.sort_key === "code") {
      sorted.sort((a, b) =>
        a.code.localeCompare(b.code, "zh-Hans-CN", { numeric: true }),
      );
    } else if (settings.sort_key === "title") {
      sorted.sort((a, b) =>
        (a.title?.trim() || a.code).localeCompare(
          b.title?.trim() || b.code,
          "zh-Hans-CN",
          { numeric: true },
        ),
      );
    } else {
      sorted.sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
    }
    return sorted;
  }, [movies, query, group, settings.sort_key]);

  const loadDetail = useCallback(async (movieId: number) => {
    setDetailLoading(true);
    try {
      const [movie, movieFiles] = await Promise.all([
        api.getMovie(movieId),
        api.getMovieFiles(movieId),
      ]);
      setDetail(movie);
      setFiles(movieFiles);
    } catch (error) {
      toast.error(`读取影片详情失败：${error}`);
      setDetail(null);
      setFiles([]);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const openMovie = useCallback(
    (movie: MovieSummary) => {
      setSelectedMovieId(movie.id);
      void loadDetail(movie.id);
    },
    [loadDetail],
  );

  const playMovie = useCallback(
    async (movieId: number) => {
      try {
        const message = await api.openMovie(movieId);
        toast.success(message);
        await refreshMovies();
      } catch (error) {
        toast.error(`打开影片失败：${error}`);
      }
    },
    [refreshMovies],
  );

  const reportImport = useCallback(
    async (
      runner: () => Promise<{
        matched: number;
        unmatched: number;
        movies_created: number;
      }>,
      emptyMessage: string,
    ) => {
      try {
        const stats = await runner();
        if (stats.matched + stats.unmatched === 0) {
          toast.error(emptyMessage);
        } else {
          toast.success(
            `入库完成：匹配 ${stats.matched}，未识别 ${stats.unmatched}，新建影片 ${stats.movies_created}。`,
          );
        }
        await Promise.all([refreshMovies(), refreshLibraries()]);
      } catch (error) {
        toast.error(`入库失败：${error}`);
      } finally {
        if (!isDemoMode) {
          window.setTimeout(clearProgress, 1200);
        }
      }
    },
    [clearProgress, refreshLibraries, refreshMovies],
  );

  const scanLibrary = useCallback(async () => {
    if (selectedId === null) {
      return;
    }
    setBusyAction("scan");
    setProgress({ phase: "scanning", current: 0, total: 0 });

    if (isDemoMode) {
      setProgress({ phase: "importing", current: 24, total: 64 });
    }

    await reportImport(
      () => api.scanLibrary(selectedId),
      "这个文件夹里没有找到视频文件。",
    );
    setBusyAction(null);
  }, [reportImport, selectedId, setProgress]);

  const addPaths = useCallback(
    async (paths: string[]) => {
      if (selectedId === null) {
        toast.error("请先选择影片库。");
        return;
      }
      if (paths.length === 0) {
        return;
      }
      setBusyAction("add");
      await reportImport(
        () => api.addVideoFiles(selectedId, paths),
        "没有可添加的视频文件。",
      );
      setBusyAction(null);
    },
    [reportImport, selectedId],
  );

  const dragging = useDragDrop(
    useCallback(
      (paths: string[]) => {
        void addPaths(paths);
      },
      [addPaths],
    ),
    selectedId !== null && busyAction === null,
  );

  const pickFiles = useCallback(async () => {
    try {
      await addPaths(await pickVideoFiles());
    } catch (error) {
      toast.error(`选择文件失败：${error}`);
    }
  }, [addPaths]);

  const generateCovers = useCallback(async () => {
    setBusyAction("covers");
    try {
      const result = await api.generateMissingCovers(selectedId);
      const firstError = result.errors[0] ? `；${result.errors[0]}` : "";
      toast.success(
        `封面补齐完成：新封面 ${result.generated}，缩略图 ${result.thumbs_generated}，失败 ${result.failed}${firstError}`,
      );
      await refreshMovies();
    } catch (error) {
      toast.error(`补齐封面失败：${error}`);
    } finally {
      setBusyAction(null);
    }
  }, [refreshMovies, selectedId]);

  const openStats = useCallback(async () => {
    setStatsOpen(true);
    setStatsLoading(true);
    try {
      setStats(await api.getLibraryStats(selectedId));
    } catch (error) {
      toast.error(`读取统计失败：${error}`);
    } finally {
      setStatsLoading(false);
    }
  }, [selectedId]);

  const toggleFavorite = useCallback(
    async (movieId: number, favorite: boolean) => {
      try {
        await api.setFavorite(movieId, favorite);
        await refreshMovies();
        if (detail?.id === movieId) {
          await loadDetail(movieId);
        }
      } catch (error) {
        toast.error(`更新收藏失败：${error}`);
      }
    },
    [detail?.id, loadDetail, refreshMovies],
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
        await Promise.all([refreshMovies(), loadDetail(detail.id)]);
        return true;
      } catch (error) {
        toast.error(`保存失败：${error}`);
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    [detail, loadDetail, refreshMovies],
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
        await Promise.all([refreshMovies(), loadDetail(detail.id)]);
      } catch (error) {
        toast.error(`封面更新失败：${error}`);
      } finally {
        setBusyAction(null);
      }
    },
    [detail, loadDetail, refreshMovies],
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
        await Promise.all([refreshMovies(), loadDetail(detail.id)]);
      } catch (error) {
        toast.error(`移除封面失败：${error}`);
      } finally {
        setBusyAction(null);
      }
    },
    [detail, loadDetail, refreshMovies],
  );

  const extractCover = useCallback(
    async (movie: MovieDetail) => {
      setBusyAction("extract");
      try {
        await api.extractMovieCover(movie.id);
        toast.success("已从视频抽取横版封面。");
        await Promise.all([refreshMovies(), loadDetail(movie.id)]);
      } catch (error) {
        toast.error(`生成封面失败：${error}`);
      } finally {
        setBusyAction(null);
      }
    },
    [loadDetail, refreshMovies],
  );

  const createLibraryAndSelect = useCallback(
    async (name: string, path: string) => {
      setBusyAction("library");
      try {
        await createLibrary(name, path);
        setLibraryDialogOpen(false);
        toast.success("影片库已创建。");
      } catch (error) {
        toast.error(`创建影片库失败：${error}`);
      } finally {
        setBusyAction(null);
      }
    },
    [createLibrary],
  );

  const pendingScrapeCount = useMemo(
    () => movies.filter((movie) => !movie.scraped_at).length,
    [movies],
  );

  const scrapeOne = useCallback(
    async (movie: MovieDetail, force: boolean) => {
      setScrapeBusy(true);
      try {
        const outcome = await api.scrapeMovie(movie.id, force);
        const filled =
          outcome.filled.length > 0
            ? `填充 ${outcome.filled.join("、")}`
            : "没有新增字段";
        toast.success(
          `刮削完成（${outcome.source}）：${filled}；类别 ${outcome.tags}，演员 ${outcome.actors}${
            outcome.cover_saved ? "，已更新封面" : ""
          }`,
        );
        outcome.warnings.forEach((warning) => toast.warning(warning));
        await Promise.all([refreshMovies(), loadDetail(movie.id)]);
      } catch (error) {
        toast.error(`刮削失败：${error}`);
        await loadDetail(movie.id);
      } finally {
        setScrapeBusy(false);
      }
    },
    [loadDetail, refreshMovies],
  );

  const scrapeBatch = useCallback(
    async (onlyMissing: boolean, force: boolean) => {
      if (selectedId === null) {
        return;
      }
      setScrapeDialogOpen(false);
      setScrapeBusy(true);
      try {
        const stats = await api.scrapeLibrary(selectedId, onlyMissing, force);
        toast.success(
          `刮削完成：成功 ${stats.succeeded} / ${stats.total}，失败 ${stats.failed}`,
        );
        stats.errors.forEach((error) => toast.error(error));
        await Promise.all([refreshMovies(), refreshLibraries()]);
      } catch (error) {
        toast.error(`批量刮削失败：${error}`);
      } finally {
        setScrapeBusy(false);
        clearScrapeProgress();
      }
    },
    [clearScrapeProgress, refreshLibraries, refreshMovies, selectedId],
  );

  const saveScrapeSettings = useCallback(
    (values: Partial<UiSettings>) => {
      Object.entries(values).forEach(([key, value]) => {
        if (value !== undefined) {
          updateSetting(key as keyof UiSettings, value as never);
        }
      });
    },
    [updateSetting],
  );

  const coverSizeIndex = clampCoverSize(
    settings.cover_mode === "portrait"
      ? settings.cover_size_portrait
      : settings.cover_size_landscape,
  );

  return (
    <TooltipProvider>
      <div className="app-foundation flex h-full w-full overflow-hidden">
        <AppSidebar
          dbReady={dbReady}
          libraries={libraries}
          selectedId={selectedId}
          onCreate={() => setLibraryDialogOpen(true)}
          onSelect={setSelectedId}
        />

        <main className="relative flex min-w-0 flex-1 flex-col">
          {selected ? (
            <div className="relative min-h-0 flex-1">
              <LibraryHeader
                ref={headerRef}
                group={group}
                library={selected}
                movieCount={visibleMovies.length}
                onGenerateCovers={() => void generateCovers()}
                onGroupChange={setGroup}
                onManualPath={() => setManualDialogOpen(true)}
                onOpenStats={() => void openStats()}
                onPickFiles={() => void pickFiles()}
                onQueryChange={setQuery}
                onScan={() => void scanLibrary()}
                onSettingsChange={updateSetting}
                progress={progress}
                scrapeProgress={scrapeProgress}
                scrapeBusy={scrapeBusy}
                pendingScrapeCount={pendingScrapeCount}
                onOpenScrapeSettings={() => setScrapeDialogOpen(true)}
                onScrapeMissing={() => void scrapeBatch(true, false)}
                onScrapeAll={() => void scrapeBatch(false, true)}
                query={query}
                seriesOptions={seriesOptions}
                settings={settings}
                studioOptions={studioOptions}
                totalCount={movies.length}
              />

              <div className="h-full overflow-y-auto" ref={scrollRef}>
                <div style={{ paddingTop: headerHeight }}>
                  {visibleMovies.length === 0 && !moviesLoading ? (
                    movies.length === 0 ? (
                      <EmptyLibraryState
                        libraryName={selected.name}
                        onManualPath={() => setManualDialogOpen(true)}
                        onPickFiles={() => void pickFiles()}
                        onScan={() => void scanLibrary()}
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
                        <SearchX className="size-6 text-muted-foreground" aria-hidden />
                        <p className="text-sm text-muted-foreground">
                          没有符合条件的影片
                        </p>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setQuery("");
                            setGroup({ kind: "all", value: null });
                          }}
                        >
                          清除筛选
                        </Button>
                      </div>
                    )
                  ) : settings.view_mode === "grid" ? (
                    <CoverWall
                      loading={moviesLoading}
                      mode={settings.cover_mode}
                      movies={visibleMovies}
                      scrollRef={scrollRef}
                      selectedId={selectedMovieId}
                      sizeIndex={coverSizeIndex}
                      onOpen={openMovie}
                      onPlay={(movie) => void playMovie(movie.id)}
                    />
                  ) : (
                    <MovieList
                      loading={moviesLoading}
                      mode={settings.cover_mode}
                      movies={visibleMovies}
                      scrollRef={scrollRef}
                      selectedId={selectedMovieId}
                      sizeIndex={coverSizeIndex}
                      onOpen={openMovie}
                      onPlay={(movie) => void playMovie(movie.id)}
                    />
                  )}
                </div>
              </div>
            </div>
          ) : (
            <NoLibraryState onCreate={() => setLibraryDialogOpen(true)} />
          )}
        </main>

        <DropOverlay active={dragging} />

        <MovieDetailSheet
          busyAction={busyAction}
          detail={detail}
          files={files}
          loading={detailLoading}
          open={selectedMovieId !== null}
          onClearCover={(kind) => void clearCover(kind)}
          onExtractCover={(movie) => void extractCover(movie)}
          onOpenChange={(open) => {
            if (!open) {
              setSelectedMovieId(null);
            }
          }}
          onPlay={(movie) => void playMovie(movie.id)}
          onScrape={(movie, force) => void scrapeOne(movie, force)}
          onSaveMeta={saveMeta}
          onToggleFavorite={(movie) => void toggleFavorite(movie.id, !movie.favorite)}
          onUploadCover={(kind) => void uploadCover(kind)}
        />

        <StatsDialog
          loading={statsLoading}
          open={statsOpen}
          stats={stats}
          onOpenChange={setStatsOpen}
        />

        <ScrapeDialog
          busy={scrapeBusy}
          logPath={logPath}
          open={scrapeDialogOpen}
          pendingCount={pendingScrapeCount}
          settings={settings}
          onOpenChange={setScrapeDialogOpen}
          onOpenLogFolder={() => {
            void api
              .openLogFolder()
              .then((path) => toast.success(`已打开日志目录：${path}`))
              .catch((error) => toast.error(`打开日志目录失败：${error}`));
          }}
          onSave={saveScrapeSettings}
          onScrapeAll={() => void scrapeBatch(false, true)}
          onScrapeMissing={() => void scrapeBatch(true, false)}
        />

        <LibraryDialog
          busy={busyAction === "library"}
          open={libraryDialogOpen}
          onOpenChange={setLibraryDialogOpen}
          onSubmit={createLibraryAndSelect}
        />

        <ManualPathDialog
          busy={busyAction === "add"}
          open={manualDialogOpen}
          onOpenChange={setManualDialogOpen}
          onSubmit={async (paths) => {
            await addPaths(paths);
            setManualDialogOpen(false);
          }}
        />

        <Toaster position="bottom-right" theme="dark" />
      </div>
    </TooltipProvider>
  );
}

export default App;
