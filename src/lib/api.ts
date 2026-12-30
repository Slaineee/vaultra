import { invoke } from "@tauri-apps/api/core";

import type {
  Assignment,
  JobItem,
  MatchChoice,
  MissingFile,
  PendingFile,
  Relocation,
  ScanRules,
  ScrapeJob,
  Snapshot,
  CoverKind,
  Library,
  LibraryDeleteSummary,
  MovieDetail,
  MovieFile,
  MovieMetaInput,
  MovieSummary,
  ScrapeBatchStats,
  ScrapeFailure,
  ScrapeOutcome,
  ScrapeResetSummary,
  ScrapeSource,
  ScanOutcome,
  UiSettings,
} from "./types";

export const isDemoMode =
  import.meta.env.DEV &&
  (import.meta.env.MODE === "demo" || import.meta.env.VITE_VAULTRA_DEMO === "1");

function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (isDemoMode) {
    return import("./mock").then(({ invokeMock }) => invokeMock<T>(command, args));
  }
  return invoke<T>(command, args).catch((error) => {
    // Argument-name and permission failures happen before the Rust command
    // body runs, so the Rust logger never sees them. Record them here.
    if (command !== "log_frontend") {
      void invoke("log_frontend", {
        level: "error",
        message: `invoke ${command} failed: ${String(error)}`,
      }).catch(() => {});
    }
    throw error;
  });
}

/**
 * Normalise a scrape rejection. A source that answers with a bot challenge
 * rejects with `{ message, needs_verification }`; demo mode and IPC-level
 * failures reject with a plain string.
 */
export function scrapeFailure(error: unknown): ScrapeFailure {
  if (error && typeof error === "object" && "message" in error) {
    const value = error as Partial<ScrapeFailure>;
    return {
      message: String(value.message ?? "刮削失败"),
      needs_verification: Boolean(value.needs_verification),
    };
  }
  return { message: String(error), needs_verification: false };
}

function encodeSetting(value: UiSettings[keyof UiSettings]) {
  return typeof value === "boolean" ? (value ? "1" : "0") : String(value);
}

// Tauri v2 converts Rust parameter names to camelCase for the JS side
// (ArgumentCase::Camel is the macro default), so every argument below is
// camelCase even though the Rust parameters stay snake_case.
export const api = {
  pendingFiles: (libraryId: number) => call<PendingFile[]>("pending_files", { libraryId }),
  ignorePending: (libraryId: number, fileId: number, ignored: boolean) =>
    call<void>("ignore_pending", { libraryId, fileId, ignored }),
  findMatches: (code: string) => call<MatchChoice[]>("find_matches", { code }),
  assignFile: (libraryId: number, assignment: Assignment) =>
    call<number>("assign_file", { libraryId, assignment }),
  configureFile: (libraryId: number, fileId: number, label: string, preferred: boolean) =>
    call<void>("configure_file", { libraryId, fileId, label, preferred }),
  checkLibraryFiles: (libraryId: number) =>
    call<MissingFile[]>("check_library_files", { libraryId }),
  relinkFile: (libraryId: number, fileId: number, path: string, pending = false) =>
    call<void>("relink_file", { libraryId, fileId, path, pending }),
  relocateLibrary: (libraryId: number, path: string, commit = false) =>
    call<Relocation>("relocate_library", { libraryId, path, commit }),
  scanRules: (libraryId: number) => call<ScanRules>("get_scan_rules", { libraryId }),
  setScanRules: (libraryId: number, rules: ScanRules) =>
    call<void>("set_scan_rules", { libraryId, rules }),
  previewScanRule: (rules: ScanRules, sample: string) =>
    call<string>("preview_scan_rule", { rules, sample }),
  savedFilters: (libraryId: number) => call<unknown>("get_saved_filters", { libraryId }),
  setSavedFilters: (libraryId: number, filters: import("./filters").Preset[]) =>
    call<void>("set_saved_filters", { libraryId, filters }),
  setMovieLocks: (movieId: number, fields: string[]) =>
    call<void>("set_movie_locks", { movieId, fields }),
  listBackups: () => call<Snapshot[]>("list_backups"),
  createBackup: () => call<Snapshot>("create_backup"),
  restoreBackup: (id: string) => call<Snapshot>("restore_backup", { id }),
  openBackupFolder: () => call<void>("open_backup_folder"),
  scrapeHistory: (libraryId: number, before: number | null = null) =>
    call<ScrapeJob[]>("scrape_history", { libraryId, before }),
  scrapeResults: (libraryId: number, taskId: number) =>
    call<JobItem[]>("scrape_results", { libraryId, taskId }),
  showMainWindow: () => call<void>("show_main_window"),
  dbSelfTest: () => call<string>("db_self_test"),

  listLibraries: () => call<Library[]>("list_libraries"),
  addLibrary: (name: string, path: string) => call<number>("add_library", { name, path }),
  renameLibrary: (libraryId: number, name: string) =>
    call<void>("rename_library", { libraryId, name }),
  reorderLibraries: (libraryIds: number[]) => call<void>("reorder_libraries", { libraryIds }),
  deleteLibrary: (libraryId: number) => call<LibraryDeleteSummary>("delete_library", { libraryId }),
  validateLibraryFolder: (path: string) => call<string>("validate_library_folder", { path }),

  /** \`search\` filters in SQLite; null means "the whole library". */
  listMovies: (libraryId: number | null, search?: string) =>
    call<MovieSummary[]>("list_movies", { libraryId, search: search ?? null }),
  getMovie: (movieId: number) => call<MovieDetail>("get_movie", { movieId }),
  getMovieFiles: (movieId: number, libraryId: number) =>
    call<MovieFile[]>("get_movie_files", { movieId, libraryId }),
  updateMovieMeta: (input: MovieMetaInput) =>
    call<void>("update_movie_meta", {
      movieId: input.movie_id,
      title: input.title,
      code: input.code,
      description: input.description,
      category: input.category,
      series: input.series,
      studio: input.studio,
      releaseDate: input.release_date,
      duration: input.duration,
      director: input.director,
      maker: input.maker,
      actors: input.actors,
    }),

  openMovie: (movieId: number, libraryId: number) =>
    call<string>("open_movie", { movieId, libraryId }),
  openMovieFile: (fileId: number, libraryId: number) =>
    call<string>("open_movie_file", { fileId, libraryId }),
  openMovieLocation: (movieId: number, libraryId: number) =>
    call<string>("open_movie_location", { movieId, libraryId }),
  openCoverFile: (movieId: number, kind: CoverKind) =>
    call<string>("open_cover_file", { movieId, kind }),
  deleteMovies: (movieIds: number[], libraryId: number) =>
    call<number>("delete_movies", { movieIds, libraryId }),

  scanLibrary: (libraryId: number) => call<ScanOutcome>("scan_library", { libraryId }),
  addVideoFiles: (libraryId: number, paths: string[]) =>
    call<ScanOutcome>("add_video_files", { libraryId, paths }),

  setMovieCover: (movieId: number, kind: CoverKind, sourcePath: string | null) =>
    call<string | null>("set_movie_cover", {
      movieId,
      kind,
      sourcePath,
    }),
  /** Fallback transport when the asset protocol cannot serve a cover. */
  coverDataUrl: (path: string) => call<string>("read_cover_data_url", { path }),

  scrapeMovie: (libraryId: number, movieId: number, force: boolean, candidateUrl?: string | null) =>
    call<ScrapeOutcome>("scrape_movie", {
      libraryId,
      movieId,
      force,
      candidateUrl: candidateUrl ?? null,
    }),
  scrapeLibrary: (libraryId: number, onlyMissing: boolean, force: boolean) =>
    call<ScrapeBatchStats>("scrape_library", {
      libraryId,
      onlyMissing,
      force,
    }),
  scrapeMovies: (libraryId: number, movieIds: number[], force: boolean) =>
    call<ScrapeBatchStats>("scrape_movies", { libraryId, movieIds, force }),
  /** Ask the running batch to stop after the movie it is working on. */
  cancelScrapeBatch: () => call<void>("cancel_scrape_batch"),

  /** Open the browser-check window for a source that uses Cloudflare. */
  openScrapeVerification: (source: ScrapeSource) =>
    call<void>("open_scrape_verification", { source }),

  /** Clear the stored credential, the metadata cache and the webview data. */
  resetScrapeState: () => call<ScrapeResetSummary>("reset_scrape_state"),

  getUiSettings: () => call<UiSettings>("get_ui_settings"),
  setUiSetting: <K extends keyof UiSettings>(key: K, value: UiSettings[K]) =>
    call<void>("set_ui_setting", { key, value: encodeSetting(value) }),
  setUiSettings: (values: Partial<UiSettings>) =>
    call<void>("set_ui_settings", {
      values: Object.fromEntries(
        Object.entries(values).map(([key, value]) => [key, encodeSetting(value)]),
      ),
    }),

  logFrontend: (level: "info" | "warn" | "error", message: string) =>
    call<void>("log_frontend", { level, message }),
  logFilePath: () => call<string | null>("log_file_path"),
  openLogFolder: () => call<string>("open_log_folder"),
};
