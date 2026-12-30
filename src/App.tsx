import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { fade, slide } from "@/lib/motion";
import { SelectionBar } from "@/components/app/SelectionBar";
import { useNavigationKeys } from "@/hooks/use-navigation-keys";
import { useResource } from "@/hooks/use-resource";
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
import { LibraryHeader } from "@/components/app/library-header";
import { ManualPathDialog } from "@/components/app/manual-path-dialog";
import { MovieDetailSheet } from "@/components/app/movie-detail-sheet";
import { RenameLibraryDialog } from "@/components/app/rename-library-dialog";
import { ResetScrapeDialog } from "@/components/app/reset-scrape-dialog";
import { ScrapeCandidateDialog } from "@/components/app/scrape-candidate-dialog";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useCoverLayout } from "@/hooks/use-cover-layout";
import { useElementHeight } from "@/hooks/use-element-height";
import { useLibraries } from "@/hooks/use-libraries";
import { AppearanceContext, useMotionMode } from "@/hooks/use-motion-mode";

import { useUiSettings } from "@/hooks/use-ui-settings";
import { useCollection } from "@/hooks/use-collection";
import { useMovieDetail } from "@/hooks/use-movie-detail";
import { useIngest } from "@/hooks/use-ingest";
import { useScraping } from "@/hooks/use-scraping";
import { useVerification } from "@/hooks/use-verification";
import { api } from "@/lib/api";
import { useDesktopStartup } from "@/hooks/use-desktop-startup";
import { useLibraryNavigation } from "@/hooks/use-library-navigation";
import { clampCoverColumns } from "@/lib/covers";
import { ALL, parsePresets, type Entity, type GroupKey } from "@/lib/filters";
import { SOURCE_NAMES } from "@/lib/preferences";
import { cn } from "@/lib/utils";
import { EntityDirectory } from "@/components/app/EntityPage";
import { ConfirmReplace } from "@/components/app/ActionFeedback";
import type { CoverKind, CoverMode, Library, MaterialMode, MovieActions, MovieSummary } from "@/lib/types";

const SettingsDialog = lazy(() =>
  import("@/components/app/settings-dialog").then((mod) => ({ default: mod.SettingsDialog })),
);
const ManagementDialog = lazy(() =>
  import("@/components/app/ManagementDialog").then((mod) => ({ default: mod.ManagementDialog })),
);
const FilterDialog = lazy(() =>
  import("@/components/app/FilterDialog").then((mod) => ({ default: mod.FilterDialog })),
);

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

  const preferences = useUiSettings();
  const { settings, ready: settingsReady, update: updateSetting } = preferences;
  // Only an open settings dialog owns a preview. Cancelling drops it without
  // sending a settings command, including when the device is forcing solid.
  const [previewMaterial, setPreviewMaterial] = useState<MaterialMode | null>(null);
  const settingsOpen = previewMaterial !== null;
  const { searchRef, collapsed, toggleSidebar } = useNavigationKeys(settings, updateSetting);
  const saved = useResource(selectedId, async () =>
    selectedId === null ? [] : parsePresets(await api.savedFilters(selectedId)),
  );
  const collection = useCollection(selectedId, settings.sort_key);
  const {
    libraryMovies,
    visibleMovies,
    group,
    query,
    selectionMode,
    selectedIds,
    selectedMovies,
    toggleSelect,
    toggleSelectionMode,
    facets,
    loading: moviesLoading,
    error: moviesError,
    refresh: refreshMovies,
    invalidateAll: invalidateMovieCache,
  } = collection;
  const { dbReady, dbError, shellReady, logPath } = useDesktopStartup(
    settingsReady && !librariesLoading && (selectedId === null || !moviesLoading),
  );
  // Register glass once the real toolbar and wall are laid out. Starting
  // a renderer in the hidden shell delays the first frame on a cold GPU.
  const appearance = useMotionMode({
    ...settings,
    material_mode: shellReady ? (previewMaterial ?? settings.material_mode) : "solid",
  });
  const { management, setManagement, pendingLibraryId, prefetchLibrary, selectLibrary, manage } =
    useLibraryNavigation(libraries, selectedId, setSelectedId, collection);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [libraryDialogOpen, setLibraryDialogOpen] = useState(false);
  const [renameLibraryTarget, setRenameLibraryTarget] = useState<Library | null>(null);
  const [deleteLibraryTarget, setDeleteLibraryTarget] = useState<Library | null>(null);
  const [manualDialogOpen, setManualDialogOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  /** Movies waiting for the delete confirmation dialog. */
  const [deleteTargets, setDeleteTargets] = useState<MovieSummary[] | null>(null);
  const [headerRef, headerHeight] = useElementHeight<HTMLElement>();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [coverColumnPreview, setCoverColumnPreview] = useState<Partial<Record<CoverMode, number>>>(
    {},
  );

  const [directory, setDirectory] = useState<GroupKey | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const { saveSettings, verifySettings, resetScrapeState, verifyJavLibrary } = useVerification(
    preferences,
    setBusyAction,
    setResetOpen,
  );

  // A scan or scrape may finish after a sidebar switch. Always refresh the
  // currently displayed library and invalidate every shared metadata cache.
  const latestRefresh = useRef({ refreshMovies, recheck: collection.recheckMissing });
  latestRefresh.current = { refreshMovies, recheck: collection.recheckMissing };
  const refreshAll = useCallback(async () => {
    invalidateMovieCache();
    await Promise.all([
      latestRefresh.current.refreshMovies(),
      latestRefresh.current.recheck(),
      refreshLibraries(),
    ]);
  }, [invalidateMovieCache, refreshLibraries]);

  const {
    selectedMovieId,
    visibleDetail,
    files,
    detailLoading,
    closeDetail,
    refreshDetail,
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
  } = useMovieDetail(selectedId, setBusyAction, refreshAll);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [selectedId, group, collection.filter, query]);
  const openLogFolder = useCallback(() => {
    void api
      .openLogFolder()
      .then((path) => toast.success(`已打开日志目录：${path}`))
      .catch((error) => toast.error(`打开日志目录失败：${error}`));
  }, []);

  const scraping = useScraping(
    selectedId,
    settings.scrape_source,
    refreshDetail,

    verifyJavLibrary,
    manage,
  );
  const {
    request: requestScrape,
    choice: scrapeChoice,
    busy: scrapeBusy,
    progress: scrapeProgress,
  } = scraping;
  const { pickFiles, addPaths, scanLibrary, progress, dragging } = useIngest(
    selectedId,
    !busyAction &&
      !libraryDialogOpen &&
      !renameLibraryTarget &&
      !deleteLibraryTarget &&
      !deleteTargets &&
      !settingsOpen &&
      !manualDialogOpen &&
      !resetOpen &&
      !management &&
      !directory &&
      !filterOpen &&
      !scrapeChoice &&
      !selectedMovieId &&
      !scraping.replace &&
      !scrapeBusy,
    refreshAll,
    setBusyAction,
    manage,
    openLogFolder,
  );
  const pendingScrapeCount = useMemo(
    () => libraryMovies.filter((m) => m.needs_scrape).length,
    [libraryMovies],
  );

  const navigate = (entity: Entity) => {
    setDirectory(null);
    closeDetail();
    collection.clearFilters();
    collection.setGroup(entity);
  };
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
      await refreshAll();
      toast.success(
        `已删除影片库“${summary.name}”：移除 ${summary.movies_deleted} 部影片记录，视频文件未改动。`,
      );
      setDeleteLibraryTarget(null);
    } catch (error) {
      toast.error(`删除影片库失败：${error}`);
    } finally {
      setBusyAction(null);
    }
  }, [deleteLibraryTarget, removeLibrary, refreshAll]);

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
        closeDetail();
      }
      collection.clearSelection();
      toast.success("已移除 " + deleted + " 部影片的库内记录，原视频已保留");
    } catch (error) {
      toast.error("删除失败", { description: String(error) });
    } finally {
      setDeleteTargets(null);
      await refreshAll();
      setBusyAction(null);
    }
  }, [
    deleteTargets,
    refreshAll,
    selectedId,
    selectedMovieId,
    closeDetail,
    collection.clearSelection,
  ]);
  const movieActions: MovieActions = useMemo(
    () => ({
      open: openMovie,
      edit: editMovie,
      play: (movie: MovieSummary) => void playMovie(movie.id),
      scrape: (movie: MovieSummary) => {
        if (movie.local_only) {
          toast.info("请先编辑番号，再开始刮削");
          return;
        }
        requestScrape({ movieId: movie.id, code: movie.code, force: false });
      },
      revealLocation: (movie: MovieSummary) => void revealLocation(movie),
      openCover: (movie: MovieSummary, kind: CoverKind) => void openCover(movie, kind),
      remove: (movie: MovieSummary) => setDeleteTargets([movie]),
    }),
    [editMovie, openCover, openMovie, playMovie, revealLocation, requestScrape],
  );

  const storedCoverColumns = clampCoverColumns(
    settings.cover_mode === "portrait"
      ? settings.cover_columns_portrait
      : settings.cover_columns_landscape,
  );
  const coverColumns = coverColumnPreview[settings.cover_mode] ?? storedCoverColumns;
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

  const activePreset = saved.data?.find(
    (preset) =>
      preset.filter === collection.filter &&
      preset.query === query &&
      preset.group.kind === group.kind &&
      preset.group.value === group.value,
  );
  return (
    <AppearanceContext.Provider value={appearance}>
      <MotionConfig transition={appearance.reduced ? { duration: 0 } : fade}>
        <TooltipProvider>
          <div
            aria-busy={!shellReady}
            data-collapsed={collapsed}
            className={cn(
              "app-foundation flex h-full w-full flex-col overflow-hidden",
              !shellReady && "invisible",
            )}
          >
            <div className="workspace flex min-h-0 flex-1 overflow-hidden">
              <AppSidebar
                collapsed={collapsed}
                onToggle={toggleSidebar}
                presets={saved.data ?? []}
                activePreset={directory ? undefined : activePreset?.name}
                section={directory ?? group.kind}
                onManage={(tab) => selected && manage(selected.id, tab)}
                onBrowse={(key) => (key === "all" ? collection.clearFilters() : setDirectory(key))}
                onPreset={(preset) =>
                  void collection.apply(preset.filter, preset.query, preset.group)
                }
                dbReady={dbReady}
                libraries={libraries}
                selectedId={selectedId}
                onCreate={() => setLibraryDialogOpen(true)}
                onDelete={setDeleteLibraryTarget}
                onOpenSettings={() => setPreviewMaterial(settings.material_mode)}
                onPrefetch={prefetchLibrary}
                onRename={setRenameLibraryTarget}
                onReorder={(ids) => void reorderLibraries(ids)}
                onSelect={(id) => {
                  setManagement(null);
                  selectLibrary(id);
                }}
                pendingId={pendingLibraryId}
              />

              <motion.main
                className="library-pane"
                layout={appearance.reduced ? false : "position"}
                layoutDependency={collapsed}
                transition={appearance.reduced ? { duration: 0 } : slide}
              >
                {!selected && <AppTitleBar />}
                {dbError && !selected ? (
                  <LibraryErrorState message={dbError} onRetry={() => window.location.reload()} />
                ) : selected ? (
                  <div className="relative h-full min-h-0">
                    <LibraryHeader
                      ref={headerRef}
                      scrollRef={scrollRef}
                      searchRef={searchRef}
                      libraryMovies={libraryMovies}
                      processing={busyAction !== null}
                      backingUp={scraping.backingUp}
                      searching={collection.searching}
                      filter={collection.filter}
                      onFilterChange={(next) => void collection.apply(next, query, group)}
                      onFilter={() => setFilterOpen(true)}
                      onManage={(tab) => manage(selected.id, tab)}
                      onRename={() => setRenameLibraryTarget(selected)}
                      onDelete={() => setDeleteLibraryTarget(selected)}
                      onReset={collection.clearFilters}
                      group={group}
                      library={selected}
                      layout={coverLayout}
                      movieCount={moviesLoading ? null : visibleMovies.length}
                      onGroupChange={collection.setGroup}
                      onColumnPreview={previewCoverColumns}
                      onManualPath={() => setManualDialogOpen(true)}
                      onPickFiles={() => void pickFiles()}
                      onQueryChange={collection.setQuery}
                      onScan={() => void scanLibrary()}
                      onToggleSelectionMode={toggleSelectionMode}
                      onSettingsChange={updateSetting}
                      progress={progress}
                      scrapeProgress={scrapeProgress}
                      scrapeBusy={scrapeBusy}
                      pendingScrapeCount={pendingScrapeCount}
                      onScrapeMissing={() => requestScrape({ onlyMissing: true, force: false })}
                      onScrapeAll={() => requestScrape({ onlyMissing: false, force: true })}
                      onCancelScrape={scraping.cancel}
                      query={query}
                      selectionMode={selectionMode}
                      settings={settings}
                      totalCount={moviesLoading ? null : libraryMovies.length}
                    />

                    <div className="relative h-full">
                      <div
                        tabIndex={-1}
                        className="collection-scroll"
                        ref={scrollRef}
                        style={{
                          scrollPaddingTop: headerHeight + 12,
                          scrollPaddingBottom: selectionMode ? 90 : 16,
                        }}
                      >
                        <div
                          style={{
                            paddingTop: headerHeight + 12,
                            paddingBottom: selectionMode ? 84 : 0,
                          }}
                        >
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
                                <p className="text-sm text-muted-foreground">没有符合条件的影片</p>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => {
                                    collection.clearFilters();
                                  }}
                                >
                                  清除筛选
                                </Button>
                              </div>
                            )
                          ) : (
                            <CoverWall
                              view={settings.view_mode}
                              libraryId={selected.id}
                              scrollMargin={headerHeight + 12}
                              actions={movieActions}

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
                    <SelectionBar
                      visible={selectionMode}
                      count={selectedMovies.length}
                      total={collection.searching ? 0 : visibleMovies.length}
                      disabled={scrapeBusy || busyAction !== null || collection.searching}
                      canScrape={selectedMovies.some((movie) => !movie.local_only)}
                      onExit={toggleSelectionMode}
                      onAll={collection.selectAll}
                      onClear={collection.clearSelection}
                      onDelete={() => setDeleteTargets(selectedMovies)}
                      onScrape={() =>
                        requestScrape({
                          ids: selectedMovies.filter((m) => !m.local_only).map((m) => m.id),
                          onlyMissing: false,
                          force: false,
                        })
                      }
                    />
                  </div>
                ) : (
                  <NoLibraryState onCreate={() => setLibraryDialogOpen(true)} />
                )}
              </motion.main>
            </div>

            <DropOverlay active={dragging} />

            <Suspense
              fallback={
                <div role="status" className="status-toast fixed right-6 bottom-6 z-50">
                  正在打开…
                </div>
              }
            >
              <AnimatePresence>
                {selected && management?.id === selected.id && (
                  <ManagementDialog
                    key={selected.id + management.tab}
                    library={selected}
                    movies={libraryMovies}
                    initial={management.tab}
                    onClose={() => setManagement(null)}
                    refresh={refreshAll}
                    processing={busyAction !== null}
                    onFilter={(filter, missing) => {
                      setManagement(null);
                      void collection.apply(filter, "", ALL, missing);
                    }}
                    jobs={{
                      libraryId: selected.id,
                      source: settings.scrape_source,
                      scraping: scrapeBusy,
                      verified: settings.scrape_verified_javlibrary,
                      onStop: scraping.cancel,
                      onBatch: (ids) => {
                        setManagement(null);
                        requestScrape({ ids, onlyMissing: false, force: false });
                      },
                      onSingle: (item) => {
                        setManagement(null);
                        requestScrape({ movieId: item.movie_id, code: item.code, force: false });
                      },
                      onVerify: () => {
                        setManagement(null);
                        verifyJavLibrary();
                      },
                    }}
                  />
                )}
                {selected && filterOpen && (
                  <FilterDialog
                    key={selected.id}
                    filter={collection.filter}
                    saved={saved}
                    query={query}
                    group={group}
                    facets={facets}
                    id={selected.id}
                    onApply={collection.apply}
                    onClose={() => setFilterOpen(false)}
                  />
                )}
                {settingsOpen && (
                  <SettingsDialog
                    key="settings"
                    busy={scrapeBusy || busyAction !== null}
                    logPath={logPath}
                    open
                    settings={{ ...settings, sidebar_collapsed: collapsed }}
                    material={previewMaterial}
                    onMaterialChange={setPreviewMaterial}
                    onOpenChange={(open) => {
                      if (!open) setPreviewMaterial(null);
                    }}
                    onOpenLogFolder={openLogFolder}
                    onSave={saveSettings}
                    onVerify={verifySettings}
                    onRequestReset={() => {
                      setPreviewMaterial(null);
                      setResetOpen(true);
                    }}
                  />
                )}
              </AnimatePresence>
            </Suspense>
            <AnimatePresence>
              {selected && directory && (
                <EntityDirectory
                  key={`entities-${selected.id}-${directory}`}
                  initial={directory}
                  facets={facets}
                  onNavigate={navigate}
                  onClose={() => setDirectory(null)}
                />
              )}
              {selected && scraping.replace && (
                <ConfirmReplace
                  key="confirm-replace"
                  source={SOURCE_NAMES[settings.scrape_source]}
                  batch={!("movieId" in scraping.replace)}
                  scope={
                    "movieId" in scraping.replace
                      ? "「" + scraping.replace.code + "」"
                      : "「" +
                        selected.name +
                        "」全部 " +
                        libraryMovies.filter((m) => !m.local_only).length +
                        " 部可刮削影片"
                  }
                  onClose={() => scraping.setReplace(null)}
                  onConfirm={scraping.confirm}
                />
              )}
            </AnimatePresence>
            <MovieDetailSheet
              summary={
                selectedMovieId !== null
                  ? (libraryMovies.find((m) => m.id === selectedMovieId) ?? null)
                  : null
              }
              mode={settings.cover_mode}
              ambient={settings.ambient_color}
              actions={movieActions}
              libraryId={selectedId ?? -1}
              refresh={refreshDetail}
              onNavigate={navigate}
              busyAction={busyAction ?? (scrapeBusy ? "scrape" : null)}

              detail={visibleDetail}
              files={visibleDetail ? files : []}
              loading={detailLoading}
              open={selectedMovieId !== null}
              onClearCover={(kind) => void clearCover(kind)}
              onOpenChange={(open) => {
                if (!open) {
                  closeDetail();
                }
              }}
              onPlay={(movie) => void playMovie(movie.id)}
              onPlayFile={(file) => void playMovieFile(file.id)}
              onScrape={(movie, force) =>
                requestScrape({ movieId: movie.id, code: movie.code, force })
              }
              onSaveMeta={saveMeta}
              startEditing={editIntent}
              onStartEditingConsumed={consumeEditIntent}
              onUploadCover={(kind) => void uploadCover(kind)}
            />

            <AnimatePresence>
              {deleteTargets && (
                <DeleteMoviesDialog
                  key="DeleteMoviesDialog"
                  libraryName={selected?.name ?? ""}
                  busy={busyAction === "delete"}
                  movies={deleteTargets}
                  inSheet={selectedMovieId !== null}
                  onConfirm={() => void confirmDelete()}
                  onOpenChange={(open) => {
                    if (!open) {
                      setDeleteTargets(null);
                    }
                  }}
                />
              )}

              {scrapeChoice && (
                <ScrapeCandidateDialog
                  key="ScrapeCandidateDialog"
                  path={scrapeChoice.path}
                  candidates={scrapeChoice.candidates}
                  code={scrapeChoice.code}
                  open
                  onOpenChange={(open) => {
                    if (!open) {
                      scraping.setChoice(null);
                    }
                  }}
                  onPick={scraping.choose}
                />
              )}
            </AnimatePresence>
            <ResetScrapeDialog
              busy={busyAction === "scrape-reset"}
              open={resetOpen}
              onConfirm={() => void resetScrapeState()}
              onOpenChange={setResetOpen}
            />

            <AnimatePresence>
              {renameLibraryTarget && (
                <RenameLibraryDialog
                  key="RenameLibraryDialog"
                  busy={busyAction === "library-rename"}
                  library={renameLibraryTarget}
                  onOpenChange={(open) => {
                    if (!open) {
                      setRenameLibraryTarget(null);
                    }
                  }}
                  onSubmit={renameLibraryAndClose}
                />
              )}

              {deleteLibraryTarget && (
                <DeleteLibraryDialog
                  key="DeleteLibraryDialog"
                  busy={busyAction === "library-delete"}
                  library={deleteLibraryTarget}
                  onConfirm={() => void deleteLibraryAndClose()}
                  onOpenChange={(open) => {
                    if (!open) {
                      setDeleteLibraryTarget(null);
                    }
                  }}
                />
              )}
            </AnimatePresence>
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
                if (await addPaths(paths)) setManualDialogOpen(false);
              }}
            />

            <Toaster position="bottom-right" theme="dark" />
          </div>
        </TooltipProvider>
      </MotionConfig>
    </AppearanceContext.Provider>
  );
}

export default App;
