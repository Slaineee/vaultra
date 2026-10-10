import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SearchX } from "lucide-react";
import { toast } from "sonner";
import { AppTitleBar } from "@/components/app/app-title-bar";
import { AppSidebar } from "@/components/app/app-sidebar";
import { CoverWall } from "@/components/app/cover-wall";
import { DeleteLibraryDialog } from "@/components/app/delete-library-dialog";
import { DeleteMoviesDialog } from "@/components/app/delete-movies-dialog";
import { DropOverlay } from "@/components/app/drop-overlay";
import {
  EmptyLibraryState,
  LibraryErrorState,
  NoLibraryState,
} from "@/components/app/empty-states";
import { LibraryDialog } from "@/components/app/library-dialog";
import { LibraryHeader, type GroupFilter } from "@/components/app/library-header";
import { ManualPathDialog } from "@/components/app/manual-path-dialog";
import { MovieDetailSheet } from "@/components/app/movie-detail-sheet";
import { MovieList } from "@/components/app/movie-list";
import { RenameLibraryDialog } from "@/components/app/rename-library-dialog";
import { ResetScrapeDialog } from "@/components/app/reset-scrape-dialog";
import { ScrapeCandidateDialog } from "@/components/app/scrape-candidate-dialog";
import { SettingsDialog } from "@/components/app/settings-dialog";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useCoverLayout } from "@/hooks/use-cover-layout";
import { useDragDrop } from "@/hooks/use-drag-drop";
import { useElementHeight } from "@/hooks/use-element-height";
import { useLibraries } from "@/hooks/use-libraries";
import { useMotionMode } from "@/hooks/use-motion-mode";
import { useMovies } from "@/hooks/use-movies";
import { useScanProgress } from "@/hooks/use-scan-progress";
import { useScrapeVerification } from "@/hooks/use-scrape-verification";
import { useScrapeProgress } from "@/hooks/use-scrape-progress";
import { useUiSettings } from "@/hooks/use-ui-settings";
import { api, isDemoMode, scrapeFailure } from "@/lib/api";
import { clampCoverColumns } from "@/lib/covers";
import { pickCoverImage, pickVideoFiles } from "@/lib/pickers";
import {
  formatScanFailure,
  formatScanFeedback,
} from "@/lib/scan-feedback";
import { cn } from "@/lib/utils";
import type {
  CoverKind,
  CoverMode,
  Library,
  MovieActions,
  MovieDetail,
  MovieFile,
  MovieMetaInput,
  MovieSummary,
  ScanOutcome,
  ScrapeCandidate,
  ScrapeSource,
  ScrapeVerificationEvent,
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

function App() {
  const {
    libraries,
    selected,
    selectedId,
    setSelectedId,
    refresh: refreshLibraries,
    loading: librariesLoading,
    create: createLibrary,
    rename: renameLibrary,
    reorder: reorderLibraries,
    remove: removeLibrary,
  } = useLibraries();
  const {
    settings,
    ready: settingsReady,
    update: updateSetting,
    reload: reloadSettings,
  } = useUiSettings();
  useMotionMode(settings.motion_mode);
  const { progress, setProgress, clear: clearProgress } = useScanProgress();
  const {
    progress: scrapeProgress,
    clear: clearScrapeProgress,
  } = useScrapeProgress();

  const [dbReady, setDbReady] = useState<boolean | null>(null);
  const [shellReady, setShellReady] = useState(false);
  const [pendingLibraryId, setPendingLibraryId] = useState<number | null>(null);
  const windowShownRef = useRef(false);
  const librarySelectionRequestRef = useRef(0);
  const scanRunRef = useRef(0);
  /** Bumped whenever an in-flight detail load has to be ignored. */
  const detailRequestRef = useRef(0);
  const [query, setQuery] = useState("");

  // The search box stays responsive while the query itself is debounced: the
  // match runs in SQLite, and the untouched library list keeps feeding the
  // filter dropdowns below.
  const debouncedQuery = useDebouncedValue(query, 160);
  const {
    movies,
    libraryMovies,
    loading: moviesLoading,
    error: moviesError,
    refresh: refreshMovies,
    invalidateAll: invalidateMovieCache,
    preload: preloadMovies,
    getCached: getCachedMovies,
  } = useMovies(selectedId, debouncedQuery);
  const [group, setGroup] = useState<GroupFilter>({ kind: "all", value: null });
  const [selectedMovieId, setSelectedMovieId] = useState<number | null>(null);
  const [detail, setDetail] = useState<MovieDetail | null>(null);
  const [detailLibraryId, setDetailLibraryId] = useState<number | null>(null);
  const [files, setFiles] = useState<MovieFile[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [libraryDialogOpen, setLibraryDialogOpen] = useState(false);
  const [renameLibraryTarget, setRenameLibraryTarget] = useState<Library | null>(null);
  const [deleteLibraryTarget, setDeleteLibraryTarget] = useState<Library | null>(null);
  const [manualDialogOpen, setManualDialogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [scrapeBusy, setScrapeBusy] = useState(false);
  /** Set when several works share the code and the user has to choose one. */
  const [scrapeChoice, setScrapeChoice] = useState<{
    movieId: number;
    code: string;
    force: boolean;
    candidates: ScrapeCandidate[];
  } | null>(null);
  const [logPath, setLogPath] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  /** Bumped after a cover write so unchanged asset paths still reload. */
  const [coverRevision, setCoverRevision] = useState(() => Date.now());
  /** Movies waiting for the delete confirmation dialog. */
  const [deleteTargets, setDeleteTargets] = useState<MovieSummary[] | null>(null);
  /** Open the detail sheet straight into its edit form. */
  const [editIntent, setEditIntent] = useState(false);
  const [headerRef, headerHeight] = useElementHeight<HTMLElement>();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [coverColumnPreview, setCoverColumnPreview] = useState<
    Partial<Record<CoverMode, number>>
  >({});

  /** Clear the one-shot edit request after the sheet enters edit mode. */
  const consumeEditIntent = useCallback(() => {
    setEditIntent(false);
  }, []);

  const refreshCoverImages = useCallback(() => {
    setCoverRevision((revision) => revision + 1);
  }, []);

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
    setDetailLibraryId(null);
    setFiles([]);
    setDetailLoading(false);
    detailRequestRef.current += 1;
    setSelectionMode(false);
    setSelectedIds(new Set());
    scrollRef.current?.scrollTo({ top: 0 });
  }, [selectedId]);

  const bootstrapReady =
    settingsReady &&
    !librariesLoading &&
    dbReady !== null &&
    (selectedId === null || !moviesLoading);

  useEffect(() => {
    if (!bootstrapReady) {
      return;
    }
    const frame = window.requestAnimationFrame(() => setShellReady(true));
    return () => window.cancelAnimationFrame(frame);
  }, [bootstrapReady]);

  useEffect(() => {
    if (!shellReady || isDemoMode || windowShownRef.current) {
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      windowShownRef.current = true;
      void api.showMainWindow().catch(() => {});
    });
    return () => window.cancelAnimationFrame(frame);
  }, [shellReady]);

  // Drop ids that disappeared (deleted, or filtered out by a library switch).
  useEffect(() => {
    setSelectedIds((previous) => {
      if (previous.size === 0) {
        return previous;
      }
      const alive = new Set(libraryMovies.map((movie) => movie.id));
      const next = new Set([...previous].filter((id) => alive.has(id)));
      return next.size === previous.size ? previous : next;
    });
  }, [libraryMovies]);

  // Filter options come from the untouched library, not from the search hits.
  const seriesOptions = useMemo(
    () => uniqueValues(libraryMovies.map((movie) => movie.series)),
    [libraryMovies],
  );
  const studioOptions = useMemo(
    () => uniqueValues(libraryMovies.map((movie) => movie.studio)),
    [libraryMovies],
  );
  const makerOptions = useMemo(
    () => uniqueValues(libraryMovies.map((movie) => movie.maker)),
    [libraryMovies],
  );
  const actorOptions = useMemo(
    () =>
      uniqueValues(
        libraryMovies.flatMap((movie) =>
          (movie.actors ?? "")
            .split(/[,，、]/)
            .map((name) => name.trim())
            .filter(Boolean),
        ),
      ),
    [libraryMovies],
  );

  const visibleMovies = useMemo(() => {
    // movies already carries the SQL search result; only the group filter and
    // the sort are left for the webview.
    const filtered = movies.filter((movie) => {
      const matchesGroup = (() => {
        if (group.kind === "all") {
          return true;
        }
        if (group.kind === "actor") {
          return (movie.actors ?? "")
            .split(/[,，、]/)
            .map((name) => name.trim())
            .includes(group.value ?? "");
        }
        const field =
          group.kind === "series"
            ? movie.series
            : group.kind === "maker"
              ? movie.maker
              : movie.studio;
        return field === group.value;
      })();
      return matchesGroup;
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
  }, [movies, group, settings.sort_key]);

  const prefetchLibrary = useCallback(
    (libraryId: number) => {
      if (libraryId === selectedId) {
        return;
      }
      void preloadMovies(libraryId).catch(() => {});
    },
    [preloadMovies, selectedId],
  );

  const selectLibrary = useCallback(
    (libraryId: number) => {
      if (libraryId === selectedId) {
        librarySelectionRequestRef.current += 1;
        setPendingLibraryId(null);
        return;
      }

      const cached = getCachedMovies(libraryId);
      if (cached) {
        librarySelectionRequestRef.current += 1;
        setPendingLibraryId(null);
        setSelectedId(libraryId);
        return;
      }

      const request = librarySelectionRequestRef.current + 1;
      librarySelectionRequestRef.current = request;
      setPendingLibraryId(libraryId);
      void preloadMovies(libraryId)
        .then(() => {
          if (librarySelectionRequestRef.current === request) {
            setSelectedId(libraryId);
            setPendingLibraryId(null);
          }
        })
        .catch((error) => {
          if (librarySelectionRequestRef.current === request) {
            setPendingLibraryId(null);
            toast.error(`读取影片库失败：${error}`);
          }
        });
    },
    [getCachedMovies, preloadMovies, selectedId, setSelectedId],
  );

  const loadDetail = useCallback(async (movieId: number) => {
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
  }, [selectedId]);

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

  const openLogFolder = useCallback(() => {
    void api
      .openLogFolder()
      .then((path) => toast.success(`已打开日志目录：${path}`))
      .catch((error) => toast.error(`打开日志目录失败：${error}`));
  }, []);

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

  const reportScan = useCallback(
    async (runner: () => Promise<ScanOutcome>) => {
      const run = async () => {
        const request = scanRunRef.current + 1;
        scanRunRef.current = request;
        setBusyAction("scan");
        setProgress({
          phase: "scanning",
          current: 0,
          total: 0,
          message: "正在扫描",
        });
        let keepProgress = false;

        try {
          const outcome = await runner();
          keepProgress = true;
          const processed = outcome.matched + outcome.unmatched;
          setProgress({
            phase: outcome.complete ? "complete" : "partial",
            current: processed,
            total: processed,
            message: outcome.complete ? "扫描完成" : "扫描未完整完成",
          });
          const feedback = formatScanFeedback(outcome);
          const options =
            feedback.showLogAction
              ? {
                  description: feedback.description,
                  action: { label: "打开日志", onClick: openLogFolder },
                }
              : undefined;

          if (feedback.tone === "success") {
            toast.success(feedback.message);
          } else if (feedback.tone === "warning") {
            toast.warning(feedback.message, options);
          } else {
            toast.info(feedback.message, options);
          }
          await Promise.all([refreshMovies(), refreshLibraries()]);
        } catch (error) {
          const feedback = formatScanFailure(error);
          toast.error(feedback.message, {
            description: feedback.description,
            action: {
              label: "重试",
              onClick: () => {
                void run();
              },
            },
          });
        } finally {
          setBusyAction(null);
          const clearIfCurrent = () => {
            if (scanRunRef.current === request) {
              clearProgress();
            }
          };
          if (keepProgress) {
            window.setTimeout(clearIfCurrent, 1200);
          } else {
            clearIfCurrent();
          }
        }
      };

      await run();
    },
    [clearProgress, openLogFolder, refreshLibraries, refreshMovies, setProgress],
  );

  const scanLibrary = useCallback(async () => {
    if (selectedId === null) {
      return;
    }
    await reportScan(() => api.scanLibrary(selectedId));
  }, [reportScan, selectedId]);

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
    selectedId !== null &&
      busyAction === null &&
      !libraryDialogOpen &&
      renameLibraryTarget === null &&
      deleteLibraryTarget === null &&
      !settingsOpen &&
      !manualDialogOpen,
  );

  const pickFiles = useCallback(async () => {
    try {
      await addPaths(await pickVideoFiles());
    } catch (error) {
      toast.error(`选择文件失败：${error}`);
    }
  }, [addPaths]);

  const saveMeta = useCallback(
    async (input: Omit<MovieMetaInput, "movie_id">) => {
      if (!detail) {
        return false;
      }
      setBusyAction("meta");
      try {
        await api.updateMovieMeta({ ...input, movie_id: detail.id });
        invalidateMovieCache();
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
    [detail, invalidateMovieCache, loadDetail, refreshMovies],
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
        invalidateMovieCache();
        refreshCoverImages();
        toast.success(kind === "portrait" ? "竖版封面已更新。" : "横版封面已更新。");
        await Promise.all([refreshMovies(), loadDetail(detail.id)]);
      } catch (error) {
        toast.error(`封面更新失败：${error}`);
      } finally {
        setBusyAction(null);
      }
    },
    [
      detail,
      invalidateMovieCache,
      loadDetail,
      refreshCoverImages,
      refreshMovies,
    ],
  );

  const clearCover = useCallback(
    async (kind: CoverKind) => {
      if (!detail) {
        return;
      }
      setBusyAction(`cover-${kind}`);
      try {
        await api.setMovieCover(detail.id, kind, null);
        invalidateMovieCache();
        refreshCoverImages();
        toast.success("封面已移除。");
        await Promise.all([refreshMovies(), loadDetail(detail.id)]);
      } catch (error) {
        toast.error(`移除封面失败：${error}`);
      } finally {
        setBusyAction(null);
      }
    },
    [
      detail,
      invalidateMovieCache,
      loadDetail,
      refreshCoverImages,
      refreshMovies,
    ],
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

  const renameLibraryAndClose = useCallback(
    async (name: string) => {
      if (!renameLibraryTarget) {
        return;
      }
      setBusyAction("library-rename");
      try {
        await renameLibrary(renameLibraryTarget.id, name);
        toast.success("影片库名称已更新。");
        setRenameLibraryTarget(null);
      } catch (error) {
        toast.error(`重命名失败：${error}`);
      } finally {
        setBusyAction(null);
      }
    },
    [renameLibrary, renameLibraryTarget],
  );

  const deleteLibraryAndClose = useCallback(async () => {
    if (!deleteLibraryTarget) {
      return;
    }
    setBusyAction("library-delete");
    try {
      const summary = await removeLibrary(deleteLibraryTarget.id);
      toast.success(
        `已删除影片库“${summary.name}”：移除 ${summary.movies_deleted} 部影片记录，视频文件未改动。`,
      );
      setDeleteLibraryTarget(null);
    } catch (error) {
      toast.error(`删除影片库失败：${error}`);
    } finally {
      setBusyAction(null);
    }
  }, [deleteLibraryTarget, removeLibrary]);

  const pendingScrapeCount = useMemo(
    () =>
      libraryMovies.filter(
        (movie) =>
          !movie.scraped_at ||
          Boolean(movie.scrape_error) ||
          !movie.title?.trim() ||
          !movie.cover_portrait ||
          !movie.cover_landscape,
      ).length,
    [libraryMovies],
  );

  /**
   * One-shot reset of everything that can keep a source looking handled: the
   * saved credential, the metadata cache and the webview's cookies + HTML
   * cache (a cached page is why the check window once skipped the challenge).
   */
  const resetScrapeState = useCallback(async () => {
    setBusyAction("scrape-reset");
    try {
      const summary = await api.resetScrapeState();
      const parts = [
        summary.credential_cleared ? "验证凭证已清除" : "没有保存的凭证",
        `元数据缓存 ${summary.cache_rows} 条`,
        summary.browsing_data_cleared ? "浏览器数据已清除" : "浏览器数据清除失败",
      ];
      const toastFn = summary.browsing_data_cleared ? toast.success : toast.warning;
      toastFn(`已重置刮削状态：${parts.join(" · ")}`);
      await reloadSettings();
      setResetOpen(false);
      return true;
    } catch (error) {
      toast.error(`重置失败：${String(error)}`);
      return false;
    } finally {
      setBusyAction(null);
    }
  }, [reloadSettings]);

  /** Open the browser-check window for a source that sits behind Cloudflare. */
  const startVerification = useCallback(
    async (
      source: ScrapeSource = "javlibrary",
      options?: { resetFirst?: boolean },
    ) => {
      if (options?.resetFirst && !(await resetScrapeState())) {
        return;
      }
      try {
        await api.openScrapeVerification(source);
      } catch (error) {
        toast.error(`无法打开验证窗口：${String(error)}`);
      }
    },
    [resetScrapeState],
  );

  /**
   * A challenge can mean two different things: no credential yet, or a saved
   * credential that the site no longer accepts. The latter must clear the stale
   * credential and browsing cache before reopening the check window.
   */
  const verifyJavLibrary = useCallback(() => {
    void startVerification("javlibrary", {
      resetFirst: settings.scrape_cookie_javlibrary.trim().length > 0,
    });
  }, [settings.scrape_cookie_javlibrary, startVerification]);

  const handleVerification = useCallback(
    (event: ScrapeVerificationEvent) => {
      if (event.status === "failed") {
        toast.error(`验证未通过：${event.message}`, {
          action: {
            label: "重新验证",
            onClick: () => void startVerification("javlibrary"),
          },
        });
        void reloadSettings();
        return;
      }
      if (event.status === "timeout") {
        toast.warning("还没有检测到通过验证，请在窗口中完成人机验证");
        return;
      }
      if (event.status === "ok") {
        toast.success("JavLibrary 验证已通过，现在可以刮削了");
        void reloadSettings();
      }
    },
    [reloadSettings, startVerification],
  );

  useScrapeVerification(handleVerification);

  const scrapeOne = useCallback(
    async (movieId: number, code: string, force: boolean, candidateUrl?: string | null) => {
      setScrapeBusy(true);
      try {
        const outcome = await api.scrapeMovie(movieId, force, candidateUrl);
        if (outcome.candidates.length > 0) {
          // The source knows several works with this code: ask instead of
          // guessing which one the user meant.
          setScrapeChoice({ movieId, code, force, candidates: outcome.candidates });
          return;
        }
        setScrapeChoice(null);
        invalidateMovieCache();
        if (outcome.cover_saved) {
          refreshCoverImages();
        }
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
        await Promise.all([refreshMovies(), loadDetail(movieId)]);
      } catch (error) {
        const failure = scrapeFailure(error);
        if (failure.needs_verification) {
          // The source wants a browser check, not a retry: offer the window.
          toast.error(failure.message, {
            duration: 15000,
            action: {
              label: "去验证",
              onClick: verifyJavLibrary,
            },
          });
        } else {
          toast.error(`刮削失败：${failure.message}`);
        }
        await loadDetail(movieId);
      } finally {
        setScrapeBusy(false);
      }
    },
    [
      invalidateMovieCache,
      loadDetail,
      refreshCoverImages,
      refreshMovies,
      verifyJavLibrary,
    ],
  );

  const scrapeBatch = useCallback(
    async (onlyMissing: boolean, force: boolean) => {
      if (selectedId === null) {
        return;
      }
      setScrapeBusy(true);
      try {
        const stats = await api.scrapeLibrary(selectedId, onlyMissing, force);
        if (stats.succeeded > 0) {
          invalidateMovieCache();
          refreshCoverImages();
        }
        if (stats.aborted) {
          toast.error(
            `刮削已中止：成功 ${stats.succeeded} / ${stats.total}，失败 ${stats.failed}`,
          );
        } else if (stats.stopped) {
          toast.info(
            `已停止刮削：成功 ${stats.succeeded} / ${stats.total}，失败 ${stats.failed}`,
          );
        } else {
          toast.success(
            `刮削完成：成功 ${stats.succeeded} / ${stats.total}，失败 ${stats.failed}`,
          );
        }
        if (stats.needs_verification) {
          toast.error("JavLibrary 需要人机验证，通过后重新刮削即可", {
            duration: 15000,
            action: {
              label: "去验证",
              onClick: verifyJavLibrary,
            },
          });
        } else {
          stats.errors.forEach((error) => toast.error(error));
        }
        await Promise.all([refreshMovies(), refreshLibraries()]);
      } catch (error) {
        const failure = scrapeFailure(error);
        if (failure.needs_verification) {
          toast.error(failure.message, {
            duration: 15000,
            action: {
              label: "去验证",
              onClick: verifyJavLibrary,
            },
          });
        } else {
          toast.error(`批量刮削失败：${failure.message}`);
        }
      } finally {
        setScrapeBusy(false);
        clearScrapeProgress();
      }
    },
    [
      clearScrapeProgress,
      invalidateMovieCache,
      refreshLibraries,
      refreshCoverImages,
      refreshMovies,
      selectedId,
      verifyJavLibrary,
    ],
  );

  const saveSettings = useCallback(
    (values: Partial<UiSettings>) => {
      Object.entries(values).forEach(([key, value]) => {
        if (value !== undefined) {
          updateSetting(key as keyof UiSettings, value as never);
        }
      });
    },
    [updateSetting],
  );

  /** Ask the batch that is running to stop after the current movie. */
  const cancelScrape = useCallback(() => {
    void api
      .cancelScrapeBatch()
      .catch((error) => toast.error(`停止刮削失败：${error}`));
  }, []);

  const revealLocation = useCallback(async (movie: MovieSummary) => {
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
  }, [selectedId]);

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

  const toggleSelect = useCallback((movie: MovieSummary) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(movie.id)) {
        next.delete(movie.id);
      } else {
        next.add(movie.id);
      }
      return next;
    });
  }, []);

  const toggleSelectionMode = useCallback(() => {
    setSelectionMode((previous) => {
      if (previous) {
        setSelectedIds(new Set());
      }
      return !previous;
    });
  }, []);

  const scrapeSelected = useCallback(async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) {
      return;
    }
    setScrapeBusy(true);
    try {
      const stats = await api.scrapeMovies(ids, false);
      if (stats.succeeded > 0) {
        invalidateMovieCache();
        refreshCoverImages();
      }
      if (stats.aborted) {
        toast.error(
          `刮削已中止：成功 ${stats.succeeded} / ${stats.total}，失败 ${stats.failed}`,
        );
      } else if (stats.stopped) {
        toast.info(
          `已停止刮削：成功 ${stats.succeeded} / ${stats.total}，失败 ${stats.failed}`,
        );
      } else {
        toast.success(
          `刮削完成：成功 ${stats.succeeded} / ${stats.total}，失败 ${stats.failed}`,
        );
      }
      if (stats.needs_verification) {
        toast.error("JavLibrary 需要人机验证，通过后重新刮削即可", {
          duration: 15000,
          action: {
            label: "去验证",
            onClick: verifyJavLibrary,
          },
        });
      } else {
        stats.errors.forEach((error) => toast.error(error));
      }
      await refreshMovies();
    } catch (error) {
      const failure = scrapeFailure(error);
      if (failure.needs_verification) {
        toast.error(failure.message, {
          duration: 15000,
          action: {
            label: "去验证",
            onClick: verifyJavLibrary,
          },
        });
      } else {
        toast.error(`批量刮削失败：${failure.message}`);
      }
    } finally {
      setScrapeBusy(false);
      clearScrapeProgress();
    }
  }, [
    clearScrapeProgress,
    invalidateMovieCache,
    refreshCoverImages,
    refreshMovies,
    selectedIds,
    verifyJavLibrary,
  ]);

  const confirmDelete = useCallback(async () => {
    if (!deleteTargets || deleteTargets.length === 0) {
      return;
    }
    const libraryId = selectedId;
    if (libraryId === null) {
      toast.error("请先选择影片库。");
      return;
    }
    const removedIds = new Set(deleteTargets.map((movie) => movie.id));
    setBusyAction("delete");
    try {
      const deleted = await api.deleteMovies([...removedIds], libraryId);
      if (selectedMovieId !== null && removedIds.has(selectedMovieId)) {
        // Drop a detail answer that is still in flight for the deleted movie.
        detailRequestRef.current += 1;
        setSelectedMovieId(null);
        setDetail(null);
        setDetailLibraryId(null);
        setFiles([]);
      }
      setSelectedIds((previous) => new Set([...previous].filter((id) => !removedIds.has(id))));
      toast.success(`已删除 ${deleted} 部影片；视频文件未改动`);
    } catch (error) {
      toast.error(`删除失败：${error}`);
    } finally {
      // A partial delete has to show up in the wall and the counts as well.
      setDeleteTargets(null);
      await Promise.all([refreshMovies(), refreshLibraries()]);
      setBusyAction(null);
    }
  }, [deleteTargets, refreshLibraries, refreshMovies, selectedId, selectedMovieId]);

  // Esc leaves batch-select mode, matching the toolbar toggle.
  useEffect(() => {
    if (!selectionMode) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectionMode(false);
        setSelectedIds(new Set());
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectionMode]);

  const movieActions: MovieActions = useMemo(
    () => ({
      open: openMovie,
      edit: editMovie,
      play: (movie: MovieSummary) => void playMovie(movie.id),
      scrape: (movie: MovieSummary) => void scrapeOne(movie.id, movie.code, false),
      revealLocation: (movie: MovieSummary) => void revealLocation(movie),
      openCover: (movie: MovieSummary, kind: CoverKind) => void openCover(movie, kind),
      remove: (movie: MovieSummary) => setDeleteTargets([movie]),
    }),
    [editMovie, openCover, openMovie, playMovie, revealLocation, scrapeOne],
  );

  const storedCoverColumns = clampCoverColumns(
    settings.cover_mode === "portrait"
      ? settings.cover_columns_portrait
      : settings.cover_columns_landscape,
  );
  const coverColumns =
    coverColumnPreview[settings.cover_mode] ?? storedCoverColumns;
  const coverLayout = useCoverLayout({
    hostRef: scrollRef,
    mode: settings.cover_mode,
    columns: coverColumns,
    measurementKey: selectedId,
  });

  const previewCoverColumns = useCallback(
    (columns: number | null) => {
      setCoverColumnPreview((previous) => {
        const next = { ...previous };
        if (columns === null) {
          delete next[settings.cover_mode];
        } else {
          next[settings.cover_mode] = columns;
        }
        return next;
      });
    },
    [settings.cover_mode],
  );

  // The previous movie's detail lingers in state while the next one loads, so
  // only hand the sheet a detail that matches the current selection. Otherwise
  // the stale panel stays on screen and its buttons act on the wrong movie.
  const visibleDetail =
    selectedMovieId !== null &&
    detail?.id === selectedMovieId &&
    detailLibraryId === selectedId
      ? detail
      : null;

  return (
    <TooltipProvider>
      <div
        aria-busy={!shellReady}
        className={cn(
          "app-foundation flex h-full w-full flex-col overflow-hidden",
          !shellReady && "invisible",
        )}
      >
        <AppTitleBar />

        <div className="flex min-h-0 flex-1 overflow-hidden">
          <AppSidebar
            dbReady={dbReady === true}
            libraries={libraries}
            selectedId={selectedId}
            onCreate={() => setLibraryDialogOpen(true)}
            onDelete={setDeleteLibraryTarget}
            onOpenSettings={() => setSettingsOpen(true)}
            onPrefetch={prefetchLibrary}
            onRename={setRenameLibraryTarget}
            onReorder={(ids) => void reorderLibraries(ids)}
            onSelect={selectLibrary}
            pendingId={pendingLibraryId}
          />

          <main className="relative flex min-w-0 flex-1 flex-col">
          {selected ? (
            <div className="relative min-h-0 flex-1">
              <LibraryHeader
                ref={headerRef}
                actorOptions={actorOptions}
                group={group}
                library={selected}
                layout={coverLayout}
                makerOptions={makerOptions}
                movieCount={moviesLoading ? null : visibleMovies.length}
                onGroupChange={setGroup}
                onColumnPreview={previewCoverColumns}
                onManualPath={() => setManualDialogOpen(true)}
                onPickFiles={() => void pickFiles()}
                onQueryChange={setQuery}
                onScan={() => void scanLibrary()}
                onClearSelection={() => setSelectedIds(new Set())}
                onDeleteSelected={() =>
                  setDeleteTargets(
                    visibleMovies.filter((movie) => selectedIds.has(movie.id)),
                  )
                }
                onScrapeSelected={() => void scrapeSelected()}
                onSelectAllVisible={() =>
                  setSelectedIds(new Set(visibleMovies.map((movie) => movie.id)))
                }
                onToggleSelectionMode={toggleSelectionMode}
                onSettingsChange={updateSetting}
                progress={progress}
                scrapeProgress={scrapeProgress}
                scrapeBusy={scrapeBusy}
                pendingScrapeCount={pendingScrapeCount}
                onScrapeMissing={() => void scrapeBatch(true, false)}
                onScrapeAll={() => void scrapeBatch(false, true)}
                onCancelScrape={cancelScrape}
                query={query}
                selectedCount={selectedIds.size}
                selectionMode={selectionMode}
                seriesOptions={seriesOptions}
                settings={settings}
                studioOptions={studioOptions}
                totalCount={moviesLoading ? null : libraryMovies.length}
              />

              <div className="relative h-full">
                <div className="h-full overflow-y-auto" ref={scrollRef}>
                  <div style={{ paddingTop: headerHeight + 12 }}>
                    {moviesError ? (
                      <LibraryErrorState
                        message={moviesError}
                        onRetry={() => void refreshMovies()}
                      />
                    ) : visibleMovies.length === 0 &&
                      (!moviesLoading || selected.movie_count === 0) ? (
                      libraryMovies.length === 0 ? (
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
                        actions={movieActions}
                        coverRevision={coverRevision}
                        loading={moviesLoading}
                        layout={coverLayout}
                        mode={settings.cover_mode}
                        movies={visibleMovies}
                        onToggleSelect={toggleSelect}
                        scrollRef={scrollRef}
                        selectedId={selectedMovieId}
                        selectedIds={selectedIds}
                        selectionMode={selectionMode}
                      />
                    ) : (
                      <MovieList
                        actions={movieActions}
                        coverRevision={coverRevision}
                        loading={moviesLoading}
                        layout={coverLayout}
                        mode={settings.cover_mode}
                        movies={visibleMovies}
                        onToggleSelect={toggleSelect}
                        scrollRef={scrollRef}
                        selectedId={selectedMovieId}
                        selectedIds={selectedIds}
                        selectionMode={selectionMode}
                      />
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <NoLibraryState onCreate={() => setLibraryDialogOpen(true)} />
          )}
          </main>
        </div>

        <DropOverlay active={dragging} />

        <MovieDetailSheet
          busyAction={busyAction ?? (scrapeBusy ? "scrape" : null)}
          coverRevision={coverRevision}
          detail={visibleDetail}
          files={visibleDetail ? files : []}
          loading={detailLoading}
          open={selectedMovieId !== null}
          onClearCover={(kind) => void clearCover(kind)}
          onOpenChange={(open) => {
            if (!open) {
              setSelectedMovieId(null);
              setEditIntent(false);
            }
          }}
          onPlay={(movie) => void playMovie(movie.id)}
          onPlayFile={(file) => void playMovieFile(file.id)}
          onScrape={(movie, force) => void scrapeOne(movie.id, movie.code, force)}
          onSaveMeta={saveMeta}
          startEditing={editIntent}
          onStartEditingConsumed={consumeEditIntent}
          onUploadCover={(kind) => void uploadCover(kind)}
        />

        <DeleteMoviesDialog
          busy={busyAction === "delete"}
          movies={deleteTargets ?? []}
          open={deleteTargets !== null}
          onConfirm={() => void confirmDelete()}
          onOpenChange={(open) => {
            if (!open) {
              setDeleteTargets(null);
            }
          }}
        />

        <ScrapeCandidateDialog
          candidates={scrapeChoice?.candidates ?? []}
          code={scrapeChoice?.code ?? ""}
          open={scrapeChoice !== null}
          onOpenChange={(open) => {
            if (!open) {
              setScrapeChoice(null);
            }
          }}
          onPick={(candidate) => {
            const choice = scrapeChoice;
            setScrapeChoice(null);
            if (choice) {
              void scrapeOne(choice.movieId, choice.code, choice.force, candidate.url);
            }
          }}
        />

        <SettingsDialog
          busy={scrapeBusy || busyAction === "scrape-reset"}
          logPath={logPath}
          open={settingsOpen}
          settings={settings}
          onOpenChange={setSettingsOpen}
          onOpenLogFolder={openLogFolder}
          onSave={saveSettings}
          onVerify={verifyJavLibrary}
          onRequestReset={() => {
            setSettingsOpen(false);
            setResetOpen(true);
          }}
        />

        <ResetScrapeDialog
          busy={busyAction === "scrape-reset"}
          open={resetOpen}
          onConfirm={() => void resetScrapeState()}
          onOpenChange={setResetOpen}
        />

        <RenameLibraryDialog
          busy={busyAction === "library-rename"}
          library={renameLibraryTarget}
          onOpenChange={(open) => {
            if (!open) {
              setRenameLibraryTarget(null);
            }
          }}
          onSubmit={renameLibraryAndClose}
        />

        <DeleteLibraryDialog
          busy={busyAction === "library-delete"}
          library={deleteLibraryTarget}
          onConfirm={() => void deleteLibraryAndClose()}
          onOpenChange={(open) => {
            if (!open) {
              setDeleteLibraryTarget(null);
            }
          }}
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
